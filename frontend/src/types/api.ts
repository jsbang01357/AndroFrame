export type RouteType =
  | "Injection"
  | "Oral"
  | "Transdermal"
  | "Sublingual"
  | "Anti-Androgen"
  | "Progesterone"
  | "GnRH-Agonist";

export type UnitType = "ng/dL" | "nmol/L";

export type PatientProfile = {
  name?: string | null;
  patient_id?: string | null;
  age: number;
  weight_kg: number;
  height_cm: number;
  ast: number | null;
  alt: number | null;
  body_fat_percent: number | null;
  first_hrt_date?: string | null;
};

export type Regimen = {
  id?: string | null;
  drug_name: string;
  route: RouteType | null;
  dose_mg: number;
  interval_days: number;
  offset_days: number;
  duration_days: number;
  is_cycling: boolean;
};

export type LabRecord = {
  id?: string | null;
  study_id?: string | null;
  day?: number | null;
  date?: string | null;
  t_ng_dl: number;
  route?: RouteType | null;
  note?: string | null;
};

export type SurgeryPlan = {
  enabled: boolean;
  selected_surgery_type?: string | null;
  anesthesia_type?: "general" | "local" | string | null;
  auto_recommend?: boolean | null;
  stop_day?: number | null;
  resume_day?: number | null;
  surgery_day?: number | null;
  stop_date?: string | null;
  resume_date?: string | null;
  surgery_date?: string | null;
  graph_days?: number | null;
  safe_threshold_ng_dl?: number | null;
};

export type SimulationSummary = {
  peak: number;
  trough: number;
  average: number;
  fluctuation: number;
  max_slope: number;
};

export type SimulationRequest = {
  profile: PatientProfile;
  regimens: Regimen[];
  days: number;
  resolution: number;
  calibration_factors?: Record<string, number>;
  stop_day?: number | null;
  resume_day?: number | null;
  unit: UnitType;
};

export type SimulationResponse = {
  t_days: number[];
  concentration_ng_dl: number[];
  concentration_nmol_l?: number[] | null;
  summary: SimulationSummary;
  summary_nmol_l?: SimulationSummary | null;
};

export type ValidationInputRow = {
  study_id: string;
  profile?: PatientProfile | null;
  drug_name: string;
  route?: RouteType | null;
  dose_mg: number;
  interval_days: number;
  last_dose_date?: string | null;
  stop_date?: string | null;
  lab_date?: string | null;
  days_since_last_dose?: number | null;
  observed_t_ng_dl: number;
};

export type ValidationResultRow = {
  study_id: string;
  observed_t_ng_dl: number;
  predicted_t_ng_dl: number;
  error: number;
  absolute_error: number;
  days_since_last_dose: number;
  drug_name: string;
  dose_mg: number;
  interval_days: number;
  route?: RouteType | null;
};

export type ValidationMetrics = {
  n: number;
  mae: number;
  rmse: number;
  bias: number;
  median_absolute_error: number;
};

export type ValidationResponse = {
  rows: ValidationResultRow[];
  metrics: ValidationMetrics;
};

export type DrugPayload = {
  name: string;
  route: RouteType;
  default_dose_mg: number;
  max_safe_dose_mg: number;
  risk_level: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  description: string;
  description_en?: string | null;
};

export type ProjectSettings = {
  default_unit: UnitType;
  default_simulation_days: number;
  default_resolution: number;
  language: string;
};

export type SafetyChecklist = {
  is_smoker: boolean;
  history_vte: boolean;
  has_migraine: boolean;
  has_uterus_ovaries: boolean;
  recent_bleeding: boolean;
  selected_interactors: string[];
};

export type AnalyteProfile = {
  display_name: string;
  short_label: string;
  base_unit: UnitType;
  alt_unit: UnitType;
  base_to_alt_factor: number;
  target_min: number;
  target_max: number;
  surgery_threshold: number;
  peak_warn: number;
  peak_critical: number;
  trough_warn: number;
  hct_warn_fraction: number;
  hct_critical_fraction: number;
  hb_warn_g_dl: number;
  hb_critical_g_dl: number;
  rmse_excellent: number;
  rmse_good: number;
};

export type StarterPreset = {
  id: string;
  label: string;
  label_en: string;
  help: string;
  regimens: Array<Pick<Regimen, "id" | "drug_name" | "route" | "dose_mg" | "interval_days">>;
};

export type AnalyteResponse = {
  analyte: AnalyteProfile;
  primary_routes: RouteType[];
  starter_presets: StarterPreset[];
};

export type RiskItem = {
  level: "CRITICAL" | "HIGH" | "MEDIUM";
  code: string;
  params: Record<string, string | number>;
};

export type HctEvaluation = {
  level: "NORMAL" | "HIGH" | "CRITICAL";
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

export type SurgeryRecommendation = {
  vte_score: number;
  vte_band: "LOW" | "MODERATE" | "HIGH" | "VERY_HIGH";
  stop_days_before: number;
  resume_days_after: number;
  surgery_risk_level: string | null;
};

export type SafetyRequest = {
  profile: PatientProfile;
  checklist: SafetyChecklist;
  summary: SimulationSummary;
  unit: UnitType;
  drug_names: string[];
  routes: Array<RouteType | null>;
  hct?: number | null;
  hb?: number | null;
  surgery_type?: string | null;
  anesthesia_is_general?: boolean;
};

export type SafetyResponse = {
  risks: RiskItem[];
  range_status: { type: string; code: string } | null;
  bone_risk: boolean;
  hct_evaluation: HctEvaluation;
  monitoring: string[];
  bmi: number;
  surgery: SurgeryRecommendation | null;
};

export type SurgeryTypeInfo = {
  name: string;
  risk: "LOW" | "MEDIUM" | "HIGH";
  cessation_weeks?: string | null;
  min_hrt_months?: number | null;
  desc?: string | null;
  desc_en?: string | null;
};

export type SafetyReference = {
  guidelines: Record<string, Record<string, number | string>>;
  surgery_types: SurgeryTypeInfo[];
  interactions: string[];
};

export type ProjectEnvelope = {
  app: string;
  version: string;
  created_at?: string | null;
  updated_at?: string | null;
  project: {
    profile: PatientProfile;
    regimens: Regimen[];
    compare_mode?: boolean;
    comparison_regimens?: Regimen[];
    labs: LabRecord[];
    calibration_factors: Record<string, number>;
    surgery_plan: SurgeryPlan;
    settings: ProjectSettings;
    safety_checklist?: SafetyChecklist;
  };
};

export type HealthResponse = {
  status: string;
  app: string;
  backend_version: string;
};
