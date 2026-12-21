import json, sys
sys.path.insert(0, "backend")
from app.core import drug_db as d

def js(o, indent=2):
    return json.dumps(o, ensure_ascii=False, indent=indent)

out = f'''/**
 * Drug database and analyte profile.
 *
 * Generated from the Python backend (`backend/app/core/drug_db.py`) so the two
 * implementations cannot drift. Regenerate rather than hand-editing.
 */

export type RouteName =
  | "Injection"
  | "Oral"
  | "Transdermal"
  | "Sublingual"
  | "Anti-Androgen"
  | "Progesterone"
  | "GnRH-Agonist";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type DrugInfo = {{
  type: RouteName;
  half_life: number;
  t_peak: number;
  bioavailability: number;
  ester_factor: number;
  default_dose: number;
  max_safe_dose: number;
  monitoring: string[];
  warning_msg: string;
  risk_level: RiskLevel;
  desc: string;
  desc_en?: string;
  metabolism?: string;
}};

/** Volume-of-distribution factors per administration route. */
export const ROUTE_CONSTANTS: Record<string, number> = {js(d.ROUTE_CONSTANTS)};

/** Reference ranges for transmasculine testosterone therapy, in ng/dL. */
export const GUIDELINES = {js(d.GUIDELINES)} as const;

/** Drives units, targets and every safety threshold. */
export const ANALYTE_PROFILE = {js(d.ANALYTE_PROFILE)} as const;

export const PRIMARY_ROUTE_TYPES: RouteName[] = {js(d.PRIMARY_ROUTE_TYPES)};

/** Testosterone undecanoate depot parameters, per hour. */
export const NEBIDO_2C_GLOBAL_DEFAULTS = {js(d.NEBIDO_2C_GLOBAL_DEFAULTS)};

export const NEBIDO_2C_DRUG_PARAMS: Record<string, Record<string, number>> = {js(d.NEBIDO_2C_DRUG_PARAMS)};

export const DRUG_DB: Record<string, DrugInfo> = {js(d.DRUG_DB_RAW)};

export const SURGERY_TYPES = {js(d.SURGERY_TYPES)} as const;

export const INTERACTION_DB: Record<string, {{ type: string; potency?: number; desc: string }}> = {js(d.INTERACTION_DB)};

export const STARTER_PRESETS = {js(d.STARTER_PRESETS)} as const;
'''

out += '''
/**
 * True when the drug should use the two-compartment depot model.
 *
 * Only the injectable depot qualifies. The legacy Streamlit build matched on
 * the drug name alone, so "Oral Testosterone Undecanoate" was also routed
 * through the depot model despite being an oral capsule with completely
 * different kinetics; requiring an injection route fixes that.
 */
export function isDepotUndecanoate(drugName: string, routeType?: string | null): boolean {
  if (routeType !== "Injection") {
    return false;
  }
  const name = String(drugName).toLowerCase();
  return name.includes("nebido") || name.includes("undecanoate");
}

/** Resolve depot parameters: global < drug-specific < profile < explicit overrides. */
export function getNebido2cParams(
  drugName?: string | null,
  profile?: { weight?: number; age?: number; body_fat?: number } | null,
  overrides?: Record<string, number> | null,
): Record<string, number> {
  const params: Record<string, number> = { ...NEBIDO_2C_GLOBAL_DEFAULTS };

  if (drugName && NEBIDO_2C_DRUG_PARAMS[drugName]) {
    Object.assign(params, NEBIDO_2C_DRUG_PARAMS[drugName]);
  }

  if (profile) {
    if (profile.weight !== undefined && profile.weight !== null) {
      const vcScale = 1.0 + ((Number(profile.weight) - 70.0) / 70.0) * 0.2;
      params.vc_scale = Math.max(0.8, Math.min(1.2, vcScale));
    }
    if (profile.body_fat !== undefined && profile.body_fat !== null) {
      const kaScale = 1.0 - ((Number(profile.body_fat) - 22.0) / 22.0) * 0.08;
      params.ka = NEBIDO_2C_GLOBAL_DEFAULTS.ka * Math.max(0.85, Math.min(1.15, kaScale));
    }
  }

  if (overrides) {
    Object.assign(params, overrides);
  }

  return params;
}

export function getDrugInfo(drugName: string): DrugInfo | undefined {
  return DRUG_DB[drugName];
}

export function listDrugs(): Array<[string, DrugInfo]> {
  return Object.entries(DRUG_DB);
}

export function getInteractionList(): string[] {
  return Object.keys(INTERACTION_DB);
}

export function isPrimaryAxisRoute(routeType?: string | null): boolean {
  return PRIMARY_ROUTE_TYPES.includes(routeType as RouteName);
}
'''
open("worker/src/core/drugDb.ts", "w", encoding="utf-8").write(out)
print("wrote worker/src/core/drugDb.ts")
