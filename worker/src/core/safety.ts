/**
 * Transmasculine safety rule engine.
 *
 * Ported from `backend/app/core/safety.py`, which in turn came from the legacy
 * Streamlit `utils.py`. All concentrations are handled in the analyte base unit
 * (ng/dL); callers convert before calling in.
 *
 * These rules are decision support only: they never replace clinician
 * judgement. Rules emit stable codes plus parameters, and the client turns them
 * into text, so clinical wording lives in one place.
 */

import { ANALYTE_PROFILE, DRUG_DB, INTERACTION_DB, SURGERY_TYPES } from "./drugDb";

export type RiskLevel = "MEDIUM" | "HIGH" | "CRITICAL";
export type HctLevel = "NORMAL" | "HIGH" | "CRITICAL";
export type VteBand = "LOW" | "MODERATE" | "HIGH" | "VERY_HIGH";

export const BASE_UNIT = ANALYTE_PROFILE.base_unit;
export const TARGET_MIN = ANALYTE_PROFILE.target_min;
export const TARGET_MAX = ANALYTE_PROFILE.target_max;
export const PEAK_WARN = ANALYTE_PROFILE.peak_warn;
export const PEAK_CRITICAL = ANALYTE_PROFILE.peak_critical;
export const TROUGH_WARN = ANALYTE_PROFILE.trough_warn;
export const HCT_RISK_AVG = ANALYTE_PROFILE.hct_risk_avg;
export const HCT_HIGH_AVG = ANALYTE_PROFILE.hct_high_avg;
export const HCT_WARN_FRACTION = ANALYTE_PROFILE.hct_warn_fraction;
export const HCT_CRITICAL_FRACTION = ANALYTE_PROFILE.hct_critical_fraction;
export const HB_WARN = ANALYTE_PROFILE.hb_warn_g_dl;
export const HB_CRITICAL = ANALYTE_PROFILE.hb_critical_g_dl;
export const INJ_FLUCT_WARN = ANALYTE_PROFILE.injection_fluct_warn_pct;
export const SLOPE_THRESHOLD = ANALYTE_PROFILE.slope_threshold_per_day;
export const BONE_RISK_TROUGH = 200.0;

export type RiskFinding = {
  level: RiskLevel;
  code: string;
  params: Record<string, string | number>;
};

export type HctEvaluation = {
  level: HctLevel;
  reasons: string[];
  hct: number | null;
  hb: number | null;
  proxy_flag: boolean;
  measured: boolean;
  injection_variability: boolean;
  thresholds: {
    hct_warn: number;
    hct_critical: number;
    hb_warn: number;
    hb_critical: number;
  };
};

/**
 * True when the rate of change is clinically notable.
 *
 * Absolute rule: more than `slope_threshold_per_day` ng/dL per day.
 * Relative rule: more than 35% of the current concentration per day, which
 * catches swings that feel large at a low baseline.
 */
export function checkSlopeRisk(slope: number, currentConc: number): boolean {
  if (Math.abs(slope) > SLOPE_THRESHOLD) {
    return true;
  }
  if (currentConc > 0) {
    return Math.abs(slope) / currentConc > 0.35;
  }
  return false;
}

/** Simple additive VTE score. */
export function calculateVteRiskScore({
  age,
  weightKg,
  heightCm,
  isSmoker,
  historyVte,
  surgeryRiskLevel,
  hasOralPrimary,
  avgLevel = null,
  peakLevel = null,
}: {
  age: number;
  weightKg: number;
  heightCm: number;
  isSmoker: boolean;
  historyVte: boolean;
  surgeryRiskLevel?: string | null;
  hasOralPrimary: boolean;
  avgLevel?: number | null;
  peakLevel?: number | null;
}): { score: number; band: VteBand } {
  let score = 0;

  const bmi = heightCm > 0 ? weightKg / (heightCm / 100) ** 2 : 0;
  if (bmi >= 30) {
    score += 2;
  } else if (bmi >= 25) {
    score += 1;
  }

  if (isSmoker) {
    score += 2;
  }

  if (age >= 60) {
    score += 2;
  } else if (age >= 45) {
    score += 1;
  }

  if (historyVte) {
    score += 3;
  }

  score += ({ HIGH: 3, MEDIUM: 2, LOW: 1 } as Record<string, number>)[surgeryRiskLevel ?? ""] ?? 0;

  if (hasOralPrimary) {
    score += 1;
  }

  if (avgLevel !== null && avgLevel !== undefined) {
    if (avgLevel >= HCT_HIGH_AVG) {
      score += 2;
    } else if (avgLevel >= HCT_RISK_AVG) {
      score += 1;
    }
  }
  if (peakLevel !== null && peakLevel !== undefined && peakLevel >= PEAK_WARN) {
    score += 1;
  }

  let band: VteBand;
  if (score <= 3) {
    band = "LOW";
  } else if (score <= 5) {
    band = "MODERATE";
  } else if (score <= 7) {
    band = "HIGH";
  } else {
    band = "VERY_HIGH";
  }

  return { score, band };
}

/** Days to stop before surgery and to wait before resuming. */
export function recommendSurgeryTimingDays({
  vteScore,
  surgeryRiskLevel,
  anesthesiaIsGeneral,
  hasOralPrimary,
  highHctRisk = false,
}: {
  vteScore: number;
  surgeryRiskLevel?: string | null;
  anesthesiaIsGeneral: boolean;
  hasOralPrimary: boolean;
  highHctRisk?: boolean;
}): { stopDaysBefore: number; resumeDaysAfter: number } {
  let stopDays: number = 0;
  if (surgeryRiskLevel === "HIGH" || vteScore >= 7 || highHctRisk) {
    stopDays = ANALYTE_PROFILE.surgery_stop_high_days;
  } else if (vteScore >= 5 || anesthesiaIsGeneral) {
    stopDays = ANALYTE_PROFILE.surgery_stop_moderate_days;
  }

  if (hasOralPrimary && vteScore >= 4) {
    stopDays = Math.max(stopDays, 5);
  }

  let resumeDays: number = anesthesiaIsGeneral
    ? ANALYTE_PROFILE.surgery_resume_general_days
    : ANALYTE_PROFILE.surgery_resume_default_days;
  if (surgeryRiskLevel === "HIGH") {
    resumeDays = Math.max(resumeDays, ANALYTE_PROFILE.surgery_resume_high_days);
  }
  if (vteScore >= 7 || highHctRisk) {
    resumeDays = Math.max(resumeDays, ANALYTE_PROFILE.surgery_resume_very_high_days);
  }

  return { stopDaysBefore: Math.trunc(stopDays), resumeDaysAfter: Math.trunc(resumeDays) };
}

export function isHighHctProxy(avgLevel: number | null | undefined): boolean {
  if (avgLevel === null || avgLevel === undefined) {
    return false;
  }
  return avgLevel >= HCT_RISK_AVG;
}

/**
 * Combine measured Hct/Hb with testosterone-exposure proxies.
 *
 * Measured labs win over the proxy; the proxy only raises the level when no
 * measured value already did.
 */
export function evaluateHctHbRisk({
  hct = null,
  hb = null,
  avgLevel = null,
  peakLevel = null,
  troughLevel = null,
  fluctuation = 0.0,
  hasInjection = false,
}: {
  hct?: number | null;
  hb?: number | null;
  avgLevel?: number | null;
  peakLevel?: number | null;
  troughLevel?: number | null;
  fluctuation?: number;
  hasInjection?: boolean;
} = {}): HctEvaluation {
  let level: HctLevel = "NORMAL";
  const reasons: string[] = [];

  if (hct !== null && hct !== undefined) {
    if (hct >= HCT_CRITICAL_FRACTION) {
      level = "CRITICAL";
      reasons.push(`Hct ${hct.toFixed(2)} >= ${HCT_CRITICAL_FRACTION.toFixed(2)}`);
    } else if (hct >= HCT_WARN_FRACTION) {
      level = "HIGH";
      reasons.push(`Hct ${hct.toFixed(2)} >= ${HCT_WARN_FRACTION.toFixed(2)}`);
    }
  }

  if (hb !== null && hb !== undefined) {
    if (hb >= HB_CRITICAL) {
      level = "CRITICAL";
      reasons.push(`Hb ${hb.toFixed(1)} >= ${HB_CRITICAL.toFixed(1)} g/dL`);
    } else if (hb >= HB_WARN && level !== "CRITICAL") {
      level = "HIGH";
      reasons.push(`Hb ${hb.toFixed(1)} >= ${HB_WARN.toFixed(1)} g/dL`);
    }
  }

  let proxyFlag = false;
  if (avgLevel !== null && avgLevel !== undefined) {
    if (avgLevel >= HCT_HIGH_AVG) {
      proxyFlag = true;
      if (level === "NORMAL") {
        level = "CRITICAL";
      }
      reasons.push(`T avg ${avgLevel.toFixed(0)} >= ${HCT_HIGH_AVG.toFixed(0)} ${BASE_UNIT}`);
    } else if (avgLevel >= HCT_RISK_AVG && level === "NORMAL") {
      proxyFlag = true;
      level = "HIGH";
      reasons.push(`T avg ${avgLevel.toFixed(0)} >= ${HCT_RISK_AVG.toFixed(0)} ${BASE_UNIT}`);
    }
  }

  const injectionVariability = Boolean(
    hasInjection &&
      (fluctuation >= INJ_FLUCT_WARN ||
        (peakLevel !== null &&
          peakLevel !== undefined &&
          troughLevel !== null &&
          troughLevel !== undefined &&
          peakLevel >= PEAK_WARN &&
          troughLevel <= TROUGH_WARN)),
  );

  return {
    level,
    reasons,
    hct: hct ?? null,
    hb: hb ?? null,
    proxy_flag: proxyFlag,
    measured: (hct !== null && hct !== undefined) || (hb !== null && hb !== undefined),
    injection_variability: injectionVariability,
    thresholds: {
      hct_warn: HCT_WARN_FRACTION,
      hct_critical: HCT_CRITICAL_FRACTION,
      hb_warn: HB_WARN,
      hb_critical: HB_CRITICAL,
    },
  };
}

/** Flag CYP3A4 interactions against CYP3A4-substrate formulations. */
export function checkDrugInteractions(drugNames: string[], otherMeds: string[]): RiskFinding[] {
  const findings: RiskFinding[] = [];
  const substrates = drugNames.filter((name) => DRUG_DB[name]?.metabolism === "CYP3A4_SUBSTRATE");
  if (!substrates.length) {
    return findings;
  }

  for (const med of otherMeds) {
    const entry = INTERACTION_DB[med];
    if (!entry) {
      continue;
    }
    const params = { med, drugs: substrates.join(", "), desc: entry.desc };
    if (entry.type === "CYP3A4_INHIBITOR") {
      findings.push({
        level: (entry.potency ?? 1.0) >= 1.4 ? "HIGH" : "MEDIUM",
        code: "interaction_cyp3a4_inhibitor",
        params,
      });
    } else if (entry.type === "CYP3A4_INDUCER") {
      findings.push({ level: "MEDIUM", code: "interaction_cyp3a4_inducer", params });
    }
  }
  return findings;
}

/** Whole months between a start date and today, as a fraction. */
export function monthsBetween(firstHrtDate: string | null | undefined, today?: string | null): number | null {
  if (!firstHrtDate) {
    return null;
  }
  const start = new Date(`${firstHrtDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) {
    return null;
  }
  const end = today ? new Date(`${today}T00:00:00Z`) : new Date();
  if (Number.isNaN(end.getTime())) {
    return null;
  }
  const days = (end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000);
  return Math.max(0.0, days / 30.44);
}

export function surgeryRiskLevel(surgeryType: string | null | undefined): string | null {
  const entry = (SURGERY_TYPES as Record<string, { risk: string }>)[surgeryType ?? ""];
  return entry ? entry.risk : null;
}

export type SafetyAnalysisInput = {
  drugNames: string[];
  routes: string[];
  age: number;
  weightKg: number;
  heightCm: number;
  ast?: number;
  alt?: number;
  peak: number;
  trough: number;
  average: number;
  maxSlope: number;
  fluctuation?: number;
  isSmoker?: boolean;
  historyVte?: boolean;
  hct?: number | null;
  hb?: number | null;
  hasUterusOvaries?: boolean;
  recentBleeding?: boolean;
  firstHrtDate?: string | null;
  otherMeds?: string[];
  today?: string | null;
};

export type SafetyAnalysisResult = {
  risks: RiskFinding[];
  range_status: { type: string; code: string } | null;
  bone_risk: boolean;
  hct_evaluation: HctEvaluation;
  monitoring: string[];
  bmi: number;
};

/** Run the full rule set. Concentrations must be in ng/dL. */
export function performSafetyAnalysis(input: SafetyAnalysisInput): SafetyAnalysisResult {
  const {
    drugNames,
    routes,
    age,
    weightKg,
    heightCm,
    ast = 20.0,
    alt = 20.0,
    peak,
    trough,
    average,
    maxSlope,
    fluctuation = 0.0,
    isSmoker = false,
    historyVte = false,
    hct = null,
    hb = null,
    hasUterusOvaries = false,
    recentBleeding = false,
    firstHrtDate = null,
    otherMeds = [],
    today = null,
  } = input;

  const findings: RiskFinding[] = [];
  const bmi = heightCm > 0 ? weightKg / (heightCm / 100) ** 2 : 0;
  const hasInjection = routes.some((route) => String(route).startsWith("Injection"));
  const isSlopeRisky = checkSlopeRisk(maxSlope, Math.max(average, 1e-6));

  // Peak exposure
  if (peak > PEAK_CRITICAL) {
    findings.push({
      level: "CRITICAL",
      code: "risk_t_peak_high",
      params: { limit: Math.trunc(PEAK_CRITICAL), unit: BASE_UNIT },
    });
  } else if (peak > PEAK_WARN) {
    findings.push({
      level: "HIGH",
      code: "risk_t_peak_high",
      params: { limit: Math.trunc(PEAK_WARN), unit: BASE_UNIT },
    });
  }

  // Erythrocytosis from average exposure
  if (average > HCT_HIGH_AVG) {
    findings.push({ level: "CRITICAL", code: "risk_t_polycythemia", params: {} });
  } else if (average > HCT_RISK_AVG) {
    findings.push({ level: "HIGH", code: "risk_t_polycythemia", params: {} });
  }

  if (isSmoker && age >= 40 && peak > TARGET_MAX) {
    findings.push({ level: "HIGH", code: "risk_t_cardiometabolic", params: {} });
  }

  if (historyVte && peak > TARGET_MAX) {
    findings.push({ level: "HIGH", code: "risk_t_vte_history", params: {} });
  }

  if (trough < TROUGH_WARN || isSlopeRisky) {
    const reasons: string[] = [];
    if (trough < TROUGH_WARN) {
      reasons.push("reason_low_trough_t");
    }
    if (isSlopeRisky) {
      reasons.push("reason_high_slope");
    }
    findings.push({ level: "MEDIUM", code: "risk_mood_swing", params: { reasons: reasons.join(",") } });
  }

  // Measured Hct/Hb
  const hctEval = evaluateHctHbRisk({
    hct,
    hb,
    avgLevel: average,
    peakLevel: peak,
    troughLevel: trough,
    fluctuation,
    hasInjection,
  });
  const summaryText = hctEval.reasons.join("; ");
  if (hctEval.level === "CRITICAL") {
    findings.push({ level: "CRITICAL", code: "risk_hct_direct_critical", params: { summary: summaryText } });
  } else if (hctEval.level === "HIGH") {
    findings.push({ level: "HIGH", code: "risk_hct_direct_high", params: { summary: summaryText } });
  }
  if (hctEval.injection_variability) {
    findings.push({ level: "MEDIUM", code: "risk_hct_injection_hint", params: {} });
  }

  // Side-effect profile with follow-up actions
  if (bmi >= 30 && (peak > PEAK_WARN || average > TARGET_MAX)) {
    findings.push({ level: "HIGH", code: "risk_t_sleep_apnea", params: {} });
  }

  if (average > TARGET_MAX || peak > PEAK_WARN || bmi >= 27) {
    findings.push({ level: "MEDIUM", code: "risk_t_bp_weight_lipid", params: {} });
  }

  if (peak > PEAK_WARN || fluctuation >= INJ_FLUCT_WARN) {
    findings.push({ level: "MEDIUM", code: "risk_t_acne_management", params: {} });
  }

  if (drugNames.some((name) => String(name).toLowerCase().includes("gel"))) {
    findings.push({ level: "MEDIUM", code: "risk_t_gel_secondary_exposure", params: {} });
  }

  // Reproductive guidance
  if (hasUterusOvaries) {
    findings.push({ level: "MEDIUM", code: "risk_repro_not_contraception", params: {} });
    const months = monthsBetween(firstHrtDate, today);
    if (months !== null && recentBleeding) {
      if (months >= 6.0) {
        findings.push({
          level: "HIGH",
          code: "risk_repro_bleeding_persist",
          params: { months: Math.trunc(months) },
        });
      } else {
        findings.push({
          level: "MEDIUM",
          code: "risk_repro_bleeding_early",
          params: { months: Math.trunc(months) },
        });
      }
    }
  }

  if (ast > 40 || alt > 40) {
    findings.push({ level: "HIGH", code: "liver_risk", params: { ast, alt } });
  }

  findings.push(...checkDrugInteractions(drugNames, otherMeds));

  // Range assessment
  let rangeStatus: { type: string; code: string } | null = null;
  if (average >= TARGET_MIN && average <= TARGET_MAX) {
    rangeStatus = { type: "success", code: "monotherapy_t_in_range" };
  } else if (average < TARGET_MIN) {
    rangeStatus = { type: "warning", code: "monotherapy_t_low" };
  } else if (average > TARGET_MAX + 150) {
    rangeStatus = { type: "warning", code: "monotherapy_t_high" };
  }

  const monitoring: string[] = [];
  for (const name of drugNames) {
    const info = DRUG_DB[name];
    if (!info) {
      continue;
    }
    for (const item of info.monitoring) {
      if (!monitoring.includes(item)) {
        monitoring.push(item);
      }
    }
  }

  return {
    risks: findings,
    range_status: rangeStatus,
    bone_risk: trough < BONE_RISK_TROUGH,
    hct_evaluation: hctEval,
    monitoring,
    bmi: Math.round(bmi * 10) / 10,
  };
}
