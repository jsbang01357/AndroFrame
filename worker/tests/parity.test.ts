/**
 * Parity tests.
 *
 * `fixtures.json` is generated from the Python backend
 * (scripts/gen_fixtures.py) so this suite checks the TypeScript port against
 * the implementation it replaces rather than against itself. Regenerate the
 * fixtures whenever the Python core changes.
 */

import { describe, expect, it } from "vitest";

import fixtures from "./fixtures.json";
import { summary } from "../src/core/metrics";
import { HormoneAnalyzer, type ScheduleItem } from "../src/core/pk";
import {
  calculateVteRiskScore,
  performSafetyAnalysis,
  recommendSurgeryTimingDays,
} from "../src/core/safety";

type PkCase = {
  profile: Record<string, number>;
  schedule: ScheduleItem[];
  days: number;
  resolution: number;
  stop_day: number | null;
  resume_day: number | null;
  calibration_factors: Record<string, number>;
  summary: { peak: number; trough: number; average: number; fluctuation: number; max_slope: number };
  n_points: number;
  samples: number[];
};

/** Floating-point arithmetic ordering differs slightly between numpy and JS. */
const RELATIVE_TOLERANCE = 1e-9;

function expectClose(actual: number, expected: number, label: string) {
  const tolerance = Math.max(Math.abs(expected) * RELATIVE_TOLERANCE, 1e-9);
  expect(Math.abs(actual - expected), `${label}: got ${actual}, expected ${expected}`).toBeLessThanOrEqual(
    tolerance,
  );
}

describe("pharmacokinetics parity with the Python backend", () => {
  const cases = fixtures.pk as unknown as PkCase[];

  it("covers every formulation and dosing pattern", () => {
    expect(cases.length).toBeGreaterThan(60);
  });

  cases.forEach((testCase, index) => {
    const drugs = testCase.schedule.map((item) => item.name).join(" + ");
    it(`case ${index} — ${drugs} (${testCase.days}d @ ${testCase.resolution}/d)`, () => {
      const analyzer = new HormoneAnalyzer(testCase.profile);
      const { tDays, concentration } = analyzer.simulateSchedule(testCase.schedule, {
        days: testCase.days,
        resolution: testCase.resolution,
        calibrationFactors: testCase.calibration_factors,
        stopDay: testCase.stop_day,
        resumeDay: testCase.resume_day,
      });

      expect(concentration.length).toBe(testCase.n_points);

      const step = Math.max(1, Math.floor(testCase.n_points / 40));
      testCase.samples.forEach((expected, sampleIndex) => {
        expectClose(concentration[sampleIndex * step], expected, `sample ${sampleIndex}`);
      });

      const actual = summary(Array.from(concentration), Array.from(tDays));
      expectClose(actual.peak, testCase.summary.peak, "peak");
      expectClose(actual.trough, testCase.summary.trough, "trough");
      expectClose(actual.average, testCase.summary.average, "average");
      expectClose(actual.fluctuation, testCase.summary.fluctuation, "fluctuation");
      expectClose(actual.max_slope, testCase.summary.max_slope, "max_slope");
    });
  });
});

type SafetyCase = {
  input: Record<string, unknown>;
  output: {
    risks: Array<{ level: string; code: string; params: Record<string, unknown> }>;
    range_status: { type: string; code: string } | null;
    bone_risk: boolean;
    hct_evaluation: { level: string; reasons: string[]; proxy_flag: boolean; injection_variability: boolean };
    monitoring: string[];
    bmi: number;
  };
};

describe("safety engine parity with the Python backend", () => {
  const cases = fixtures.safety as unknown as SafetyCase[];

  cases.forEach((testCase, index) => {
    it(`safety case ${index}`, () => {
      const input = testCase.input as Record<string, never>;
      const actual = performSafetyAnalysis({
        drugNames: (input.drug_names as unknown as string[]) ?? [],
        routes: (input.routes as unknown as string[]) ?? [],
        age: input.age as unknown as number,
        weightKg: input.weight_kg as unknown as number,
        heightCm: input.height_cm as unknown as number,
        ast: (input.ast as unknown as number) ?? 20.0,
        alt: (input.alt as unknown as number) ?? 20.0,
        peak: input.peak as unknown as number,
        trough: input.trough as unknown as number,
        average: input.average as unknown as number,
        maxSlope: input.max_slope as unknown as number,
        fluctuation: (input.fluctuation as unknown as number) ?? 0,
        isSmoker: Boolean(input.is_smoker),
        historyVte: Boolean(input.history_vte),
        hct: (input.hct as unknown as number) ?? null,
        hb: (input.hb as unknown as number) ?? null,
        hasUterusOvaries: Boolean(input.has_uterus_ovaries),
        recentBleeding: Boolean(input.recent_bleeding),
        firstHrtDate: (input.first_hrt_date as unknown as string) ?? null,
        otherMeds: (input.other_meds as unknown as string[]) ?? [],
        today: (input.today as unknown as string) ?? null,
      });

      // Same findings, same order, same severities and parameters.
      expect(actual.risks.map((risk) => `${risk.level}:${risk.code}`)).toEqual(
        testCase.output.risks.map((risk) => `${risk.level}:${risk.code}`),
      );
      actual.risks.forEach((risk, riskIndex) => {
        expect(risk.params).toEqual(testCase.output.risks[riskIndex].params);
      });

      expect(actual.range_status).toEqual(testCase.output.range_status);
      expect(actual.bone_risk).toBe(testCase.output.bone_risk);
      expect(actual.monitoring).toEqual(testCase.output.monitoring);
      expect(actual.bmi).toBeCloseTo(testCase.output.bmi, 6);

      expect(actual.hct_evaluation.level).toBe(testCase.output.hct_evaluation.level);
      expect(actual.hct_evaluation.reasons).toEqual(testCase.output.hct_evaluation.reasons);
      expect(actual.hct_evaluation.proxy_flag).toBe(testCase.output.hct_evaluation.proxy_flag);
      expect(actual.hct_evaluation.injection_variability).toBe(
        testCase.output.hct_evaluation.injection_variability,
      );
    });
  });
});

type VteCase = {
  input: {
    age: number;
    weight_kg: number;
    height_cm: number;
    is_smoker: boolean;
    history_vte: boolean;
    surgery_risk_level: string;
    has_oral_primary: boolean;
    avg_level?: number;
    peak_level?: number;
  };
  general: boolean;
  score: number;
  band: string;
  stop: number;
  resume: number;
};

describe("VTE scoring and surgery timing parity", () => {
  const cases = fixtures.vte as unknown as VteCase[];

  cases.forEach((testCase, index) => {
    it(`vte case ${index} (general anesthesia: ${testCase.general})`, () => {
      const { score, band } = calculateVteRiskScore({
        age: testCase.input.age,
        weightKg: testCase.input.weight_kg,
        heightCm: testCase.input.height_cm,
        isSmoker: testCase.input.is_smoker,
        historyVte: testCase.input.history_vte,
        surgeryRiskLevel: testCase.input.surgery_risk_level,
        hasOralPrimary: testCase.input.has_oral_primary,
        avgLevel: testCase.input.avg_level ?? null,
        peakLevel: testCase.input.peak_level ?? null,
      });
      expect(score).toBe(testCase.score);
      expect(band).toBe(testCase.band);

      const { stopDaysBefore, resumeDaysAfter } = recommendSurgeryTimingDays({
        vteScore: score,
        surgeryRiskLevel: testCase.input.surgery_risk_level,
        anesthesiaIsGeneral: testCase.general,
        hasOralPrimary: testCase.input.has_oral_primary,
        highHctRisk: (testCase.input.avg_level ?? 0) >= 700,
      });
      expect(stopDaysBefore).toBe(testCase.stop);
      expect(resumeDaysAfter).toBe(testCase.resume);
    });
  });
});
