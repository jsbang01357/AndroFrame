/**
 * AndroFrame Cloudflare Worker.
 *
 * Serves the built React SPA from static assets and answers the same `/api`
 * surface the FastAPI backend did, so the frontend needs no changes beyond the
 * report export path.
 *
 * The PDF endpoint is deliberately absent: reportlab cannot run on Workers, so
 * the client exports the print-ready HTML report instead.
 */

import {
  ANALYTE_PROFILE,
  DRUG_DB,
  GUIDELINES,
  PRIMARY_ROUTE_TYPES,
  STARTER_PRESETS,
  SURGERY_TYPES,
  getInteractionList,
  listDrugs,
} from "./core/drugDb";
import { summary as summarize, mae, rmse, bias, medianAbsoluteError } from "./core/metrics";
import { HormoneAnalyzer, regimenToScheduleItem, type Regimen } from "./core/pk";
import {
  calculateVteRiskScore,
  isHighHctProxy,
  performSafetyAnalysis,
  recommendSurgeryTimingDays,
  surgeryRiskLevel,
} from "./core/safety";
import { convertNmolToNgDl, convertSeriesNgDlToNmol, type UnitType } from "./core/units";

export type Env = {
  ASSETS: Fetcher;
};

const APP_NAME = "AndroFrame";
const APP_VERSION = "2.0.0";

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function badRequest(detail: string): Response {
  return json({ detail }, 400);
}

type PatientProfile = {
  name?: string | null;
  patient_id?: string | null;
  age?: number;
  weight_kg?: number;
  height_cm?: number;
  ast?: number | null;
  alt?: number | null;
  body_fat_percent?: number | null;
  first_hrt_date?: string | null;
};

function buildAnalyzer(profile: PatientProfile = {}): HormoneAnalyzer {
  return new HormoneAnalyzer({
    user_weight: profile.weight_kg ?? 70.0,
    user_age: profile.age ?? 25,
    ast: profile.ast ?? 20.0,
    alt: profile.alt ?? 20.0,
    body_fat: profile.body_fat_percent ?? 22.0,
    user_height: profile.height_cm ?? 170.0,
  });
}

type SimulationRequest = {
  profile?: PatientProfile;
  regimens?: Regimen[];
  days?: number;
  resolution?: number;
  calibration_factors?: Record<string, number> | null;
  stop_day?: number | null;
  resume_day?: number | null;
  unit?: UnitType;
};

function simulate(body: SimulationRequest) {
  const regimens = body.regimens ?? [];
  const analyzer = buildAnalyzer(body.profile ?? {});
  const days = Math.min(Math.max(Math.trunc(body.days ?? 90), 1), 365);
  const resolution = Math.min(Math.max(Math.trunc(body.resolution ?? 24), 2), 240);

  const { tDays, concentration } = analyzer.simulateSchedule(regimens.map(regimenToScheduleItem), {
    days,
    resolution,
    calibrationFactors: body.calibration_factors ?? {},
    stopDay: body.stop_day ?? null,
    resumeDay: body.resume_day ?? null,
  });

  const tList = Array.from(tDays);
  const ngDlList = Array.from(concentration);
  const baseSummary = summarize(ngDlList, tList);

  let nmolList: number[] | null = null;
  let nmolSummary: ReturnType<typeof summarize> | null = null;
  if (body.unit === "nmol/L") {
    nmolList = convertSeriesNgDlToNmol(ngDlList);
    nmolSummary = summarize(nmolList, tList);
  }

  return {
    t_days: tList,
    concentration_ng_dl: ngDlList,
    concentration_nmol_l: nmolList,
    summary: baseSummary,
    summary_nmol_l: nmolSummary,
  };
}

function handleSimulate(body: SimulationRequest): Response {
  const regimens = body.regimens ?? [];
  const unknown = [...new Set(regimens.filter((r) => !DRUG_DB[r.drug_name]).map((r) => r.drug_name))].sort();
  if (unknown.length) {
    return badRequest(`Unknown drug names: ${unknown.join(", ")}`);
  }
  return json(simulate(body));
}

type ValidationInputRow = {
  study_id: string;
  profile?: PatientProfile | null;
  drug_name: string;
  route?: string | null;
  dose_mg: number;
  interval_days: number;
  last_dose_date?: string | null;
  stop_date?: string | null;
  lab_date?: string | null;
  days_since_last_dose?: number | null;
  observed_t_ng_dl: number;
};

function daysBetweenDates(from: string, to: string): number {
  const start = new Date(`${from}T00:00:00Z`).getTime();
  const end = new Date(`${to}T00:00:00Z`).getTime();
  return Math.round((end - start) / (24 * 60 * 60 * 1000));
}

function daysSinceLastDose(row: ValidationInputRow): number {
  if (row.days_since_last_dose !== null && row.days_since_last_dose !== undefined) {
    return Number(row.days_since_last_dose);
  }
  if (row.last_dose_date && row.lab_date) {
    return daysBetweenDates(row.last_dose_date, row.lab_date);
  }
  throw new Error(
    `Row ${row.study_id} needs either days_since_last_dose or both last_dose_date and lab_date`,
  );
}

function handleValidate(body: { rows?: ValidationInputRow[] }): Response {
  const rows = body.rows ?? [];
  const resultRows = [];
  const observedValues: number[] = [];
  const predictedValues: number[] = [];

  for (const row of rows) {
    let elapsed: number;
    try {
      elapsed = daysSinceLastDose(row);
    } catch (error) {
      return badRequest(error instanceof Error ? error.message : String(error));
    }

    const stopDay =
      row.stop_date && row.lab_date && row.last_dose_date
        ? daysBetweenDates(row.last_dose_date, row.stop_date)
        : null;

    const response = simulate({
      profile: row.profile ?? {},
      regimens: [
        {
          drug_name: row.drug_name,
          route: row.route ?? null,
          dose_mg: row.dose_mg,
          interval_days: row.interval_days,
        },
      ],
      days: Math.max(2, Math.trunc(elapsed) + 2),
      resolution: 24,
      stop_day: stopDay,
      unit: "ng/dL",
    });

    let closestIdx = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < response.t_days.length; i += 1) {
      const distance = Math.abs(response.t_days[i] - elapsed);
      if (distance < bestDistance) {
        bestDistance = distance;
        closestIdx = i;
      }
    }

    const predicted = response.concentration_ng_dl[closestIdx];
    const error = predicted - row.observed_t_ng_dl;

    observedValues.push(row.observed_t_ng_dl);
    predictedValues.push(predicted);
    resultRows.push({
      study_id: row.study_id,
      observed_t_ng_dl: row.observed_t_ng_dl,
      predicted_t_ng_dl: predicted,
      error,
      absolute_error: Math.abs(error),
      days_since_last_dose: elapsed,
      drug_name: row.drug_name,
      dose_mg: row.dose_mg,
      interval_days: row.interval_days,
      route: row.route ?? null,
    });
  }

  return json({
    rows: resultRows,
    metrics: {
      n: resultRows.length,
      mae: mae(observedValues, predictedValues),
      rmse: rmse(observedValues, predictedValues),
      bias: bias(observedValues, predictedValues),
      median_absolute_error: medianAbsoluteError(observedValues, predictedValues),
    },
  });
}

type SafetyRequest = {
  profile?: PatientProfile;
  checklist?: {
    is_smoker?: boolean;
    history_vte?: boolean;
    has_migraine?: boolean;
    has_uterus_ovaries?: boolean;
    recent_bleeding?: boolean;
    selected_interactors?: string[];
  };
  summary: { peak: number; trough: number; average: number; fluctuation: number; max_slope: number };
  unit?: UnitType;
  drug_names?: string[];
  routes?: Array<string | null>;
  hct?: number | null;
  hb?: number | null;
  surgery_type?: string | null;
  anesthesia_is_general?: boolean;
  today?: string | null;
};

/** Safety thresholds live in ng/dL; convert incoming nmol/L values. */
function toBaseUnit(value: number, unit: UnitType | undefined): number {
  return unit === "nmol/L" ? convertNmolToNgDl(value) : value;
}

function handleSafety(body: SafetyRequest): Response {
  if (!body?.summary) {
    return badRequest("summary is required");
  }

  const profile = body.profile ?? {};
  const checklist = body.checklist ?? {};
  const unit = body.unit ?? "ng/dL";
  const routes = (body.routes ?? []).filter((route): route is string => Boolean(route));
  const drugNames = body.drug_names ?? [];

  const peak = toBaseUnit(body.summary.peak, unit);
  const trough = toBaseUnit(body.summary.trough, unit);
  const average = toBaseUnit(body.summary.average, unit);
  const maxSlope = toBaseUnit(body.summary.max_slope, unit);

  const result = performSafetyAnalysis({
    drugNames,
    routes,
    age: profile.age ?? 25,
    weightKg: profile.weight_kg ?? 70,
    heightCm: profile.height_cm ?? 170,
    ast: profile.ast ?? 20.0,
    alt: profile.alt ?? 20.0,
    peak,
    trough,
    average,
    maxSlope,
    fluctuation: body.summary.fluctuation,
    isSmoker: Boolean(checklist.is_smoker),
    historyVte: Boolean(checklist.history_vte),
    hct: body.hct ?? null,
    hb: body.hb ?? null,
    hasUterusOvaries: Boolean(checklist.has_uterus_ovaries),
    recentBleeding: Boolean(checklist.recent_bleeding),
    firstHrtDate: profile.first_hrt_date ?? null,
    otherMeds: checklist.selected_interactors ?? [],
    today: body.today ?? null,
  });

  let surgery = null;
  if (body.surgery_type) {
    const risk = surgeryRiskLevel(body.surgery_type);
    const hasOralPrimary = routes.includes("Oral");
    const { score, band } = calculateVteRiskScore({
      age: profile.age ?? 25,
      weightKg: profile.weight_kg ?? 70,
      heightCm: profile.height_cm ?? 170,
      isSmoker: Boolean(checklist.is_smoker),
      historyVte: Boolean(checklist.history_vte),
      surgeryRiskLevel: risk,
      hasOralPrimary,
      avgLevel: average,
      peakLevel: peak,
    });
    const highHct = isHighHctProxy(average) || result.hct_evaluation.level !== "NORMAL";
    const { stopDaysBefore, resumeDaysAfter } = recommendSurgeryTimingDays({
      vteScore: score,
      surgeryRiskLevel: risk,
      anesthesiaIsGeneral: Boolean(body.anesthesia_is_general),
      hasOralPrimary,
      highHctRisk: highHct,
    });
    surgery = {
      vte_score: score,
      vte_band: band,
      stop_days_before: stopDaysBefore,
      resume_days_after: resumeDaysAfter,
      surgery_risk_level: risk,
    };
  }

  return json({ ...result, surgery });
}

function handleDrugs(): Response {
  return json({
    drugs: listDrugs().map(([name, info]) => ({
      name,
      route: info.type,
      default_dose_mg: info.default_dose,
      max_safe_dose_mg: info.max_safe_dose,
      risk_level: info.risk_level,
      description: info.desc,
      description_en: info.desc_en ?? null,
    })),
  });
}

function handleSafetyReference(): Response {
  return json({
    guidelines: GUIDELINES,
    surgery_types: Object.entries(SURGERY_TYPES).map(([name, payload]) => ({
      name,
      risk: payload.risk,
      cessation_weeks: "cessation_weeks" in payload ? payload.cessation_weeks : null,
      min_hrt_months: "min_hrt_months" in payload ? payload.min_hrt_months : null,
      desc: payload.desc,
      desc_en: payload.desc_en ?? null,
    })),
    interactions: getInteractionList(),
  });
}

/** Fill in timestamps and echo the project back, matching the old validator. */
function handleProjectValidate(body: Record<string, unknown>): Response {
  const now = new Date().toISOString();
  const createdAt = (body.created_at as string | null) ?? now;
  return json({
    app: APP_NAME,
    version: (body.version as string | null) ?? APP_VERSION,
    created_at: createdAt,
    updated_at: (body.updated_at as string | null) ?? createdAt,
    project: body.project ?? {},
  });
}

async function readJson<T>(request: Request): Promise<T> {
  return (await request.json()) as T;
}

async function handleApi(request: Request, url: URL): Promise<Response | null> {
  const { pathname } = url;

  if (pathname === "/health") {
    return json({ status: "ok", app: APP_NAME, backend_version: APP_VERSION });
  }

  if (pathname === "/api/drugs" && request.method === "GET") {
    return handleDrugs();
  }

  if (pathname === "/api/analyte" && request.method === "GET") {
    return json({
      analyte: ANALYTE_PROFILE,
      primary_routes: PRIMARY_ROUTE_TYPES,
      starter_presets: STARTER_PRESETS,
    });
  }

  if (pathname === "/api/safety/reference" && request.method === "GET") {
    return handleSafetyReference();
  }

  if (request.method === "POST") {
    let body: unknown;
    try {
      body = await readJson(request);
    } catch {
      return badRequest("Request body must be valid JSON");
    }

    switch (pathname) {
      case "/api/simulate":
        return handleSimulate(body as SimulationRequest);
      case "/api/validate":
        return handleValidate(body as { rows?: ValidationInputRow[] });
      case "/api/safety":
        return handleSafety(body as SafetyRequest);
      case "/api/project/validate":
        return handleProjectValidate(body as Record<string, unknown>);
      default:
        break;
    }
  }

  if (pathname.startsWith("/api/")) {
    return json({ detail: "Not found" }, 404);
  }

  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    try {
      const apiResponse = await handleApi(request, url);
      if (apiResponse) {
        return apiResponse;
      }
    } catch (error) {
      return json({ detail: error instanceof Error ? error.message : String(error) }, 500);
    }

    // Everything else is the SPA; the assets binding handles its own fallback.
    return env.ASSETS.fetch(request);
  },
};
