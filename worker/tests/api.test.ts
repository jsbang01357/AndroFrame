/**
 * API surface tests for the Worker.
 *
 * These drive the exported fetch handler directly with a stub ASSETS binding,
 * so no wrangler runtime is needed.
 */

import { describe, expect, it } from "vitest";

import worker, { type Env } from "../src/index";

const ASSETS_MARKER = "<!doctype html><title>spa</title>";

const env: Env = {
  ASSETS: {
    fetch: async () => new Response(ASSETS_MARKER, { headers: { "Content-Type": "text/html" } }),
  } as unknown as Fetcher,
};

function get(path: string): Promise<Response> {
  return worker.fetch(new Request(`https://androframe.test${path}`), env);
}

function post(path: string, body: unknown): Promise<Response> {
  return worker.fetch(
    new Request(`https://androframe.test${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    env,
  );
}

const profile = { age: 28, weight_kg: 70, height_cm: 172, ast: 20, alt: 20, body_fat_percent: 22 };

const weeklyInjection = {
  drug_name: "Testosterone Enanthate (IM)",
  route: "Injection",
  dose_mg: 100,
  interval_days: 7,
};

describe("health and catalogue", () => {
  it("reports health", async () => {
    const response = await get("/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", app: "AndroFrame", backend_version: "2.0.0" });
  });

  it("lists only testosterone formulations", async () => {
    const payload = (await (await get("/api/drugs")).json()) as { drugs: Array<{ name: string }> };
    expect(payload.drugs).toHaveLength(6);
    expect(payload.drugs.every((drug) => drug.name.includes("Testosterone"))).toBe(true);
  });

  it("describes the analyte as testosterone in ng/dL", async () => {
    const payload = (await (await get("/api/analyte")).json()) as {
      analyte: { short_label: string; base_unit: string };
      primary_routes: string[];
      starter_presets: unknown[];
    };
    expect(payload.analyte.short_label).toBe("T");
    expect(payload.analyte.base_unit).toBe("ng/dL");
    expect(payload.primary_routes).toEqual(["Injection", "Transdermal", "Oral"]);
    expect(payload.starter_presets.length).toBeGreaterThanOrEqual(2);
  });

  it("exposes the safety reference tables", async () => {
    const payload = (await (await get("/api/safety/reference")).json()) as {
      surgery_types: unknown[];
      interactions: string[];
    };
    expect(payload.surgery_types).toHaveLength(4);
    expect(payload.interactions).toContain("Grapefruit (자몽)");
  });
});

describe("simulation", () => {
  it("returns a plausible male-range curve for weekly enanthate", async () => {
    const response = await post("/api/simulate", {
      profile,
      regimens: [weeklyInjection],
      days: 60,
      resolution: 24,
    });
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      t_days: number[];
      concentration_ng_dl: number[];
      summary: { peak: number; trough: number; average: number };
    };
    expect(payload.t_days).toHaveLength(1440);
    expect(payload.summary.average).toBeGreaterThan(300);
    expect(payload.summary.average).toBeLessThan(1200);
    // The steady-state metric must not report the pre-first-dose zero.
    expect(payload.summary.trough).toBeGreaterThan(0);
  });

  it("rejects unknown drugs with 400", async () => {
    const response = await post("/api/simulate", {
      profile,
      regimens: [{ drug_name: "Estradiol Valerate", route: "Injection", dose_mg: 1, interval_days: 1 }],
    });
    expect(response.status).toBe(400);
    expect((await response.json()) as { detail: string }).toMatchObject({
      detail: expect.stringContaining("Estradiol Valerate") as unknown as string,
    });
  });

  it("handles an empty regimen list", async () => {
    const payload = (await (
      await post("/api/simulate", { profile, regimens: [], days: 10, resolution: 24 })
    ).json()) as { concentration_ng_dl: number[]; summary: { peak: number } };
    expect(Math.max(...payload.concentration_ng_dl)).toBe(0);
    expect(payload.summary.peak).toBe(0);
  });

  it("converts to nmol/L on request", async () => {
    const payload = (await (
      await post("/api/simulate", {
        profile,
        regimens: [weeklyInjection],
        days: 60,
        resolution: 24,
        unit: "nmol/L",
      })
    ).json()) as {
      concentration_nmol_l: number[] | null;
      summary: { peak: number };
      summary_nmol_l: { peak: number } | null;
    };
    expect(payload.concentration_nmol_l).not.toBeNull();
    expect(payload.summary_nmol_l!.peak).toBeLessThan(payload.summary.peak);
  });

  it("leaves a gap between stop and resume", async () => {
    const payload = (await (
      await post("/api/simulate", {
        profile,
        regimens: [weeklyInjection],
        days: 60,
        resolution: 24,
        stop_day: 14,
        resume_day: 35,
      })
    ).json()) as { t_days: number[]; concentration_ng_dl: number[] };

    const inWindow = (lo: number, hi: number) =>
      payload.concentration_ng_dl.filter((_, i) => payload.t_days[i] >= lo && payload.t_days[i] <= hi);
    expect(Math.max(...inWindow(30, 34))).toBeLessThan(Math.max(...inWindow(10, 14)));
  });
});

describe("safety", () => {
  const baseBody = {
    profile: { age: 30, weight_kg: 70, height_cm: 172, ast: 20, alt: 20 },
    checklist: {},
    summary: { peak: 650, trough: 420, average: 520, fluctuation: 44, max_slope: 60 },
    unit: "ng/dL",
    drug_names: ["Testosterone Enanthate (IM)"],
    routes: ["Injection"],
  };

  it("keeps an in-range regimen clean", async () => {
    const payload = (await (await post("/api/safety", baseBody)).json()) as {
      risks: Array<{ code: string }>;
      range_status: { code: string };
      bone_risk: boolean;
    };
    const codes = payload.risks.map((risk) => risk.code);
    expect(codes).not.toContain("risk_t_peak_high");
    expect(codes).not.toContain("risk_t_polycythemia");
    expect(payload.range_status.code).toBe("monotherapy_t_in_range");
    expect(payload.bone_risk).toBe(false);
  });

  it("flags a high peak and average as critical", async () => {
    const payload = (await (
      await post("/api/safety", {
        ...baseBody,
        summary: { peak: 1400, trough: 500, average: 900, fluctuation: 60, max_slope: 120 },
      })
    ).json()) as { risks: Array<{ level: string; code: string }> };
    const byCode = Object.fromEntries(payload.risks.map((risk) => [risk.code, risk.level]));
    expect(byCode.risk_t_peak_high).toBe("CRITICAL");
    expect(byCode.risk_t_polycythemia).toBe("CRITICAL");
  });

  it("converts nmol/L input before applying thresholds", async () => {
    const payload = (await (
      await post("/api/safety", {
        ...baseBody,
        unit: "nmol/L",
        summary: { peak: 48.6, trough: 17.4, average: 31.2, fluctuation: 60, max_slope: 4.2 },
      })
    ).json()) as { risks: Array<{ code: string }> };
    expect(payload.risks.map((risk) => risk.code)).toContain("risk_t_peak_high");
  });

  it("scales the surgery recommendation with risk", async () => {
    const low = (await (
      await post("/api/safety", { ...baseBody, surgery_type: "흉부 남성화 수술 (Top Surgery)" })
    ).json()) as { surgery: { vte_score: number; stop_days_before: number } };
    const high = (await (
      await post("/api/safety", {
        ...baseBody,
        surgery_type: "메타이디오플라스티/팔로플라스티",
        anesthesia_is_general: true,
        checklist: { is_smoker: true, history_vte: true },
        profile: { age: 52, weight_kg: 95, height_cm: 170 },
      })
    ).json()) as { surgery: { vte_score: number; stop_days_before: number; vte_band: string } };

    expect(high.surgery.vte_score).toBeGreaterThan(low.surgery.vte_score);
    expect(high.surgery.stop_days_before).toBeGreaterThanOrEqual(low.surgery.stop_days_before);
    expect(["HIGH", "VERY_HIGH"]).toContain(high.surgery.vte_band);
  });
});

describe("validation", () => {
  it("computes metrics across rows", async () => {
    const payload = (await (
      await post("/api/validate", {
        rows: [
          { study_id: "case-1", drug_name: "Testosterone Enanthate (IM)", route: "Injection", dose_mg: 100, interval_days: 7, days_since_last_dose: 7, observed_t_ng_dl: 550 },
          { study_id: "case-2", drug_name: "Testosterone Gel 1%", route: "Transdermal", dose_mg: 50, interval_days: 1, days_since_last_dose: 1, observed_t_ng_dl: 480 },
        ],
      })
    ).json()) as { rows: unknown[]; metrics: { n: number; mae: number; rmse: number } };

    expect(payload.metrics.n).toBe(2);
    expect(payload.rows).toHaveLength(2);
    expect(payload.metrics.mae).toBeGreaterThanOrEqual(0);
    expect(payload.metrics.rmse).toBeGreaterThanOrEqual(0);
  });

  it("derives elapsed days from dates", async () => {
    const payload = (await (
      await post("/api/validate", {
        rows: [
          {
            study_id: "case-dates",
            drug_name: "Testosterone Enanthate (IM)",
            route: "Injection",
            dose_mg: 100,
            interval_days: 7,
            last_dose_date: "2026-01-01",
            lab_date: "2026-01-08",
            observed_t_ng_dl: 500,
          },
        ],
      })
    ).json()) as { rows: Array<{ days_since_last_dose: number }> };
    expect(payload.rows[0].days_since_last_dose).toBe(7);
  });

  it("rejects a row with no way to date the dose", async () => {
    const response = await post("/api/validate", {
      rows: [{ study_id: "bad", drug_name: "Testosterone Enanthate (IM)", dose_mg: 100, interval_days: 7, observed_t_ng_dl: 500 }],
    });
    expect(response.status).toBe(400);
  });
});

describe("routing", () => {
  it("echoes a project through the validator", async () => {
    const payload = (await (
      await post("/api/project/validate", { project: { regimens: [] }, version: "2.0.0" })
    ).json()) as { app: string; created_at: string; updated_at: string };
    expect(payload.app).toBe("AndroFrame");
    expect(payload.created_at).toBeTruthy();
    expect(payload.updated_at).toBe(payload.created_at);
  });

  it("404s an unknown API path instead of serving the SPA", async () => {
    const response = await get("/api/nope");
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("spa");
  });

  it("serves the SPA for app routes", async () => {
    expect(await (await get("/surgery")).text()).toContain("spa");
  });

  it("returns 400 on malformed JSON", async () => {
    const response = await worker.fetch(
      new Request("https://androframe.test/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{not json",
      }),
      env,
    );
    expect(response.status).toBe(400);
  });
});
