import { z } from "zod";

import type { ProjectEnvelope, RouteType, SafetyChecklist } from "../types/api";

const routeSchema = z.enum([
  "Injection",
  "Oral",
  "Transdermal",
  "Sublingual",
  "Anti-Androgen",
  "Progesterone",
  "GnRH-Agonist",
]);

const safetyChecklistSchema = z.object({
  is_smoker: z.boolean().default(false),
  history_vte: z.boolean().default(false),
  has_migraine: z.boolean().default(false),
  has_uterus_ovaries: z.boolean().default(false),
  recent_bleeding: z.boolean().default(false),
  selected_interactors: z.array(z.string()).default([]),
});

const projectEnvelopeSchema = z.object({
  app: z.string(),
  version: z.string(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  project: z.object({
    profile: z.object({
      name: z.string().nullable().optional(),
      patient_id: z.string().nullable().optional(),
      age: z.number(),
      weight_kg: z.number(),
      height_cm: z.number(),
      ast: z.number().nullable(),
      alt: z.number().nullable(),
      body_fat_percent: z.number().nullable(),
      first_hrt_date: z.string().nullable().optional(),
    }),
    regimens: z.array(
      z.object({
        id: z.string().nullable().optional(),
        drug_name: z.string(),
        route: routeSchema.nullable().optional(),
        dose_mg: z.number(),
        interval_days: z.number(),
        offset_days: z.number(),
        duration_days: z.number(),
        is_cycling: z.boolean(),
      }),
    ),
    compare_mode: z.boolean().optional().default(false),
    comparison_regimens: z
      .array(
        z.object({
          id: z.string().nullable().optional(),
          drug_name: z.string(),
          route: routeSchema.nullable().optional(),
          dose_mg: z.number(),
          interval_days: z.number(),
          offset_days: z.number(),
          duration_days: z.number(),
          is_cycling: z.boolean(),
        }),
      )
      .optional()
      .default([]),
    labs: z.array(
      z.object({
        id: z.string().nullable().optional(),
        study_id: z.string().nullable().optional(),
        day: z.number().nullable().optional(),
        date: z.string().nullable().optional(),
        t_ng_dl: z.number(),
        route: routeSchema.nullable().optional(),
        note: z.string().nullable().optional(),
      }),
    ),
    calibration_factors: z.record(z.number()),
    surgery_plan: z.object({
      enabled: z.boolean(),
      selected_surgery_type: z.string().nullable().optional(),
      anesthesia_type: z.string().nullable().optional(),
      auto_recommend: z.boolean().nullable().optional(),
      stop_day: z.number().nullable().optional(),
      resume_day: z.number().nullable().optional(),
      surgery_day: z.number().nullable().optional(),
      stop_date: z.string().nullable().optional(),
      resume_date: z.string().nullable().optional(),
      surgery_date: z.string().nullable().optional(),
      graph_days: z.number().nullable().optional(),
      safe_threshold_ng_dl: z.number().nullable().optional(),
    }),
    settings: z.object({
      default_unit: z.union([z.literal("ng/dL"), z.literal("nmol/L")]),
      default_simulation_days: z.number(),
      default_resolution: z.number(),
      language: z.string(),
    }),
    safety_checklist: safetyChecklistSchema.optional(),
  }),
});

const legacySessionSchema = z.object({
  version: z.string(),
  timestamp: z.string().optional(),
  profile: z.record(z.any()),
  schedule: z.array(z.record(z.any())),
  schedule_b: z.array(z.record(z.any())).optional(),
  compare_mode: z.boolean().optional(),
  calibration_factors: z.record(z.number()).optional(),
  lab_history: z.record(z.array(z.object({ day: z.number(), value: z.number() }))).optional(),
  session_state: z.record(z.any()).optional(),
});

function coerceRoute(route: unknown): RouteType | null {
  if (typeof route !== "string") {
    return null;
  }
  const parsed = routeSchema.safeParse(route);
  return parsed.success ? parsed.data : null;
}

function defaultSafetyChecklist(): SafetyChecklist {
  return {
    is_smoker: false,
    history_vte: false,
    has_migraine: false,
    has_uterus_ovaries: false,
    recent_bleeding: false,
    selected_interactors: [],
  };
}

function convertLegacyScheduleToRegimens(schedule: Array<Record<string, unknown>>) {
  return schedule.map((item, index) => ({
    id: String(item.id ?? `legacy-${index + 1}`),
    drug_name: String(item.name ?? "Unknown"),
    route: coerceRoute(item.type),
    dose_mg: Number(item.dose ?? 0),
    interval_days: Number(item.interval ?? 14),
    offset_days: Number(item.offset ?? 0),
    duration_days: Number(item.duration ?? 1),
    is_cycling: Boolean(item.is_cycling ?? false),
  }));
}

function convertLegacyLabHistoryToLabs(labHistory: Record<string, Array<{ day: number; value: number }>>) {
  const labs: ProjectEnvelope["project"]["labs"] = [];

  for (const [route, records] of Object.entries(labHistory)) {
    for (const [index, record] of records.entries()) {
      labs.push({
        id: `${route}-${index + 1}`,
        study_id: null,
        day: record.day,
        date: null,
        t_ng_dl: record.value,
        route: coerceRoute(route),
        note: "Imported from legacy lab history",
      });
    }
  }

  return labs;
}

function convertLegacySessionToProjectEnvelope(input: z.infer<typeof legacySessionSchema>): ProjectEnvelope {
  const sessionState = input.session_state ?? {};
  const safety: SafetyChecklist = {
    is_smoker: Boolean(sessionState.is_smoker),
    history_vte: Boolean(sessionState.history_vte),
    has_migraine: Boolean(sessionState.has_migraine),
    has_uterus_ovaries: Boolean(sessionState.has_uterus_ovaries),
    recent_bleeding: Boolean(sessionState.recent_bleeding),
    selected_interactors: Array.isArray(sessionState.selected_interactors)
      ? sessionState.selected_interactors.map((item) => String(item))
      : [],
  };

  return {
    app: "AndroFrame",
    version: "2.0.0-alpha",
    created_at: input.timestamp ?? new Date().toISOString(),
    updated_at: input.timestamp ?? new Date().toISOString(),
    project: {
      profile: {
        name: typeof input.profile.name === "string" ? input.profile.name : null,
        patient_id: typeof input.profile.patient_id === "string" ? input.profile.patient_id : null,
        age: Number(input.profile.age ?? 25),
        weight_kg: Number(input.profile.weight ?? input.profile.weight_kg ?? 60),
        height_cm: Number(input.profile.height ?? input.profile.height_cm ?? 170),
        ast: input.profile.ast != null ? Number(input.profile.ast) : null,
        alt: input.profile.alt != null ? Number(input.profile.alt) : null,
        body_fat_percent:
          input.profile.body_fat != null
            ? Number(input.profile.body_fat)
            : input.profile.body_fat_percent != null
              ? Number(input.profile.body_fat_percent)
              : null,
        first_hrt_date:
          typeof input.profile.first_hrt_date === "string" ? input.profile.first_hrt_date : null,
      },
      regimens: convertLegacyScheduleToRegimens(input.schedule),
      compare_mode: Boolean(input.compare_mode ?? sessionState.compare_mode),
      comparison_regimens: convertLegacyScheduleToRegimens(input.schedule_b ?? []),
      labs: convertLegacyLabHistoryToLabs(input.lab_history ?? {}),
      calibration_factors: input.calibration_factors ?? {},
      surgery_plan: {
        enabled: Boolean(sessionState.surgery_mode),
        selected_surgery_type:
          typeof sessionState.selected_surgery_type === "string" ? sessionState.selected_surgery_type : null,
        anesthesia_type: typeof sessionState.anesthesia_type === "string" ? sessionState.anesthesia_type : null,
        auto_recommend:
          typeof sessionState.surgery_auto_recommend === "boolean" ? sessionState.surgery_auto_recommend : null,
        stop_day: sessionState.stop_day != null ? Number(sessionState.stop_day) : null,
        resume_day: sessionState.resume_day != null ? Number(sessionState.resume_day) : null,
        surgery_day:
          sessionState.stop_day != null && sessionState.resume_day != null
            ? Math.round((Number(sessionState.stop_day) + Number(sessionState.resume_day)) / 2)
            : null,
        stop_date: typeof sessionState.stop_date === "string" ? sessionState.stop_date : null,
        resume_date: typeof sessionState.resume_date === "string" ? sessionState.resume_date : null,
        surgery_date: typeof sessionState.surgery_date === "string" ? sessionState.surgery_date : null,
        graph_days: sessionState.surg_sim_duration != null ? Number(sessionState.surg_sim_duration) : null,
        safe_threshold_ng_dl: 700,
      },
      settings: {
        default_unit:
          sessionState.unit_choice === "nmol/L" || sessionState.unit_choice === "ng/dL"
            ? sessionState.unit_choice
            : "ng/dL",
        default_simulation_days: 90,
        default_resolution: 24,
        language: typeof sessionState.lang === "string" ? sessionState.lang : "KO",
      },
      safety_checklist: safety,
    },
  };
}

export function toProjectEnvelope(project: ProjectEnvelope["project"]): ProjectEnvelope {
  const now = new Date().toISOString();
  return {
    app: "AndroFrame",
    version: "2.0.0-alpha",
    created_at: now,
    updated_at: now,
    project,
  };
}

export function downloadProjectFile(project: ProjectEnvelope) {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `androframe-project-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function parseProjectFile(file: File): Promise<ProjectEnvelope> {
  const text = await file.text();
  const parsed = JSON.parse(text);

  const current = projectEnvelopeSchema.safeParse(parsed);
  if (current.success) {
    return current.data as ProjectEnvelope;
  }

  const legacy = legacySessionSchema.safeParse(parsed);
  if (legacy.success) {
    return convertLegacySessionToProjectEnvelope(legacy.data);
  }

  throw current.error;
}
