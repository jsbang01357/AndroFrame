import type { ProjectEnvelope, RouteType } from "../types/api";

export type PatientDb = Record<string, ProjectEnvelope["project"]>;

const DB_VERSION = "EMR_DB_2.0";
const ROUTES: RouteType[] = [
  "Injection",
  "Oral",
  "Transdermal",
  "Sublingual",
  "Anti-Androgen",
  "Progesterone",
  "GnRH-Agonist",
];

function coerceRoute(value: unknown): RouteType | null {
  return typeof value === "string" && ROUTES.includes(value as RouteType) ? (value as RouteType) : null;
}

function downloadTextFile(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function csvEscape(value: unknown) {
  const text = typeof value === "string" ? value : JSON.stringify(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const nextChar = text[index + 1];
    if (char === '"' && inQuotes && nextChar === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && nextChar === "\n") {
        index += 1;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((item) => item.some((value) => value.trim() !== ""));
}

function requireCsvColumn(header: string[], name: string) {
  const index = header.indexOf(name);
  if (index < 0) {
    throw new Error(`Unsupported patient DB CSV: missing ${name}`);
  }
  return index;
}

function legacyPatientToProject(payload: Record<string, unknown>): ProjectEnvelope["project"] | null {
  const profile = payload.profile;
  if (!profile || typeof profile !== "object") {
    return null;
  }
  const legacyProfile = profile as Record<string, unknown>;
  const schedule = Array.isArray(payload.schedule) ? payload.schedule : [];
  const scheduleB = Array.isArray(payload.schedule_b) ? payload.schedule_b : [];
  const convertSchedule = (items: unknown[]) =>
    items.map((item, index) => {
      const regimen = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      return {
        id: String(regimen.id ?? `legacy-${index + 1}`),
        drug_name: String(regimen.name ?? "Unknown"),
        route: coerceRoute(regimen.type),
        dose_mg: Number(regimen.dose ?? 0),
        interval_days: Number(regimen.interval ?? 14),
        offset_days: Number(regimen.offset ?? 0),
        duration_days: Number(regimen.duration ?? 1),
        is_cycling: Boolean(regimen.is_cycling),
      };
    });

  return {
    profile: {
      name: typeof legacyProfile.name === "string" ? legacyProfile.name : null,
      patient_id: typeof legacyProfile.patient_id === "string" ? legacyProfile.patient_id : null,
      age: Number(legacyProfile.age ?? 25),
      weight_kg: Number(legacyProfile.weight ?? 60),
      height_cm: Number(legacyProfile.height ?? 170),
      ast: legacyProfile.ast != null ? Number(legacyProfile.ast) : null,
      alt: legacyProfile.alt != null ? Number(legacyProfile.alt) : null,
      body_fat_percent: legacyProfile.body_fat != null ? Number(legacyProfile.body_fat) : null,
      first_hrt_date: typeof legacyProfile.first_hrt_date === "string" ? legacyProfile.first_hrt_date : null,
    },
    regimens: convertSchedule(schedule),
    compare_mode: Boolean(payload.compare_mode),
    comparison_regimens: convertSchedule(scheduleB),
    labs: [],
    calibration_factors:
      payload.calibration_factors && typeof payload.calibration_factors === "object"
        ? (payload.calibration_factors as Record<string, number>)
        : {},
    surgery_plan: { enabled: false },
    settings: {
      default_unit: "ng/dL",
      default_simulation_days: 90,
      default_resolution: 24,
      language: "KO",
    },
    safety_checklist: {
      is_smoker: false,
      history_vte: false,
      has_migraine: false,
      has_uterus_ovaries: false,
      recent_bleeding: false,
      selected_interactors: [],
    },
  };
}

export function downloadPatientDbJson(patientDb: PatientDb) {
  const payload = {
    version: DB_VERSION,
    exported_at: new Date().toISOString(),
    patients: patientDb,
  };
  downloadTextFile(
    JSON.stringify(payload, null, 2),
    `androframe-patient-db-${new Date().toISOString().slice(0, 10)}.json`,
    "application/json;charset=utf-8",
  );
}

export function downloadPatientDbCsv(patientDb: PatientDb) {
  const header = [
    "label",
    "name",
    "patient_id",
    "profile",
    "regimens",
    "compare_mode",
    "comparison_regimens",
    "labs",
    "calibration_factors",
    "surgery_plan",
    "settings",
    "safety_checklist",
  ];
  const rows = Object.entries(patientDb).map(([label, project]) => [
    label,
    project.profile.name ?? "",
    project.profile.patient_id ?? "",
    project.profile,
    project.regimens,
    project.compare_mode ?? false,
    project.comparison_regimens ?? [],
    project.labs,
    project.calibration_factors,
    project.surgery_plan,
    project.settings,
    project.safety_checklist ?? {},
  ]);
  const csv = [
    header.map(csvEscape).join(","),
    ...rows.map((row) => row.map(csvEscape).join(",")),
  ].join("\n");
  downloadTextFile(
    `\ufeff${csv}`,
    `androframe-patient-db-${new Date().toISOString().slice(0, 10)}.csv`,
    "text/csv;charset=utf-8",
  );
}

export async function parsePatientDbFile(file: File): Promise<PatientDb> {
  const text = await file.text();

  if (file.name.toLowerCase().endsWith(".csv")) {
    const rows = parseCsv(text.replace(/^\ufeff/, ""));
    const [header, ...body] = rows;
    if (!header) {
      throw new Error("Unsupported patient DB CSV");
    }
    const labelIndex = requireCsvColumn(header, "label");
    const profileIndex = requireCsvColumn(header, "profile");
    const regimensIndex = requireCsvColumn(header, "regimens");
    const compareModeIndex = requireCsvColumn(header, "compare_mode");
    const comparisonRegimensIndex = requireCsvColumn(header, "comparison_regimens");
    const labsIndex = requireCsvColumn(header, "labs");
    const calibrationFactorsIndex = requireCsvColumn(header, "calibration_factors");
    const surgeryPlanIndex = requireCsvColumn(header, "surgery_plan");
    const settingsIndex = requireCsvColumn(header, "settings");
    const safetyChecklistIndex = requireCsvColumn(header, "safety_checklist");
    const db: PatientDb = {};
    for (const row of body) {
      const label = row[labelIndex];
      if (!label) {
        continue;
      }
      const profile = JSON.parse(row[profileIndex] || "{}");
      db[label] = {
        profile,
        regimens: JSON.parse(row[regimensIndex] || "[]"),
        compare_mode: String(row[compareModeIndex] || "").toLowerCase() === "true",
        comparison_regimens: JSON.parse(row[comparisonRegimensIndex] || "[]"),
        labs: JSON.parse(row[labsIndex] || "[]"),
        calibration_factors: JSON.parse(row[calibrationFactorsIndex] || "{}"),
        surgery_plan: JSON.parse(row[surgeryPlanIndex] || "{\"enabled\":false}"),
        settings: JSON.parse(row[settingsIndex] || "{\"default_unit\":\"ng/dL\",\"default_simulation_days\":90,\"default_resolution\":24,\"language\":\"KO\"}"),
        safety_checklist: JSON.parse(row[safetyChecklistIndex] || "{}"),
      };
    }
    return db;
  }

  const parsed = JSON.parse(text);
  if (parsed?.version === DB_VERSION && parsed.patients && typeof parsed.patients === "object") {
    return parsed.patients as PatientDb;
  }
  if (parsed?.version === "DB_1.0" && parsed.patients && typeof parsed.patients === "object") {
    const db: PatientDb = {};
    for (const [label, payload] of Object.entries(parsed.patients as Record<string, Record<string, unknown>>)) {
      const project = legacyPatientToProject(payload);
      if (project) {
        db[label] = project;
      }
    }
    return db;
  }
  const project = legacyPatientToProject(parsed);
  if (project) {
    const name = project.profile.name ?? "Unknown";
    const patientId = project.profile.patient_id ?? "No ID";
    return { [`${name} (${patientId})`]: project };
  }
  throw new Error("Unsupported patient DB file");
}
