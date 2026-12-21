/**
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

export type DrugInfo = {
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
};

/** Volume-of-distribution factors per administration route. */
export const ROUTE_CONSTANTS: Record<string, number> = {
  "Injection": 117.0,
  "Oral": 12.0,
  "Transdermal": 30.0,
  "Anti-Androgen": 4.0,
  "Sublingual": 12.0,
  "Progesterone": 12.0,
  "GnRH-Agonist": 117.0
};

/** Reference ranges for transmasculine testosterone therapy, in ng/dL. */
export const GUIDELINES = {
  "TRANSMASC_TARGET": {
    "source": "Transmasculine maintenance target",
    "t_min": 400.0,
    "t_max": 700.0
  },
  "TRANSMASC_SURGERY": {
    "source": "Transmasculine peri-op helper threshold",
    "t_upper": 700.0
  },
  "TRANSMASC_SPIKE": {
    "source": "Transmasculine acute spike warning",
    "t_peak_warn": 1000.0,
    "t_peak_critical": 1300.0
  },
  "LIVER_HEALTH": {
    "ast_max": 40.0,
    "alt_max": 40.0,
    "unit": "U/L"
  }
} as const;

/** Drives units, targets and every safety threshold. */
export const ANALYTE_PROFILE = {
  "display_name": "Testosterone",
  "short_label": "T",
  "base_unit": "ng/dL",
  "alt_unit": "nmol/L",
  "base_to_alt_factor": 0.0347,
  "target_min": 400.0,
  "target_max": 700.0,
  "surgery_threshold": 700.0,
  "acute_spike": 1500.0,
  "slope_threshold_per_day": 300.0,
  "peak_warn": 1000.0,
  "peak_critical": 1300.0,
  "trough_warn": 300.0,
  "hct_risk_avg": 700.0,
  "hct_high_avg": 850.0,
  "hct_warn_fraction": 0.5,
  "hct_critical_fraction": 0.54,
  "hb_warn_g_dl": 16.5,
  "hb_critical_g_dl": 18.5,
  "injection_fluct_warn_pct": 45.0,
  "surgery_stop_moderate_days": 3,
  "surgery_stop_high_days": 7,
  "surgery_resume_default_days": 3,
  "surgery_resume_general_days": 5,
  "surgery_resume_high_days": 7,
  "surgery_resume_very_high_days": 10,
  "rmse_excellent": 80.0,
  "rmse_good": 150.0
} as const;

export const PRIMARY_ROUTE_TYPES: RouteName[] = [
  "Injection",
  "Transdermal",
  "Oral"
];

/** Testosterone undecanoate depot parameters, per hour. */
export const NEBIDO_2C_GLOBAL_DEFAULTS = {
  "ka": 0.0018,
  "k10": 0.0006,
  "k12": 0.00035,
  "k21": 0.00025,
  "dose_scale": 0.08,
  "vc_scale": 1.0
};

export const NEBIDO_2C_DRUG_PARAMS: Record<string, Record<string, number>> = {
  "Testosterone Undecanoate (Long-acting IM)": {
    "ka": 0.0018,
    "k10": 0.0006,
    "k12": 0.00035,
    "k21": 0.00025,
    "dose_scale": 0.08,
    "vc_scale": 1.0
  }
};

export const DRUG_DB: Record<string, DrugInfo> = {
  "Testosterone Enanthate (IM)": {
    "type": "Injection",
    "half_life": 120.0,
    "t_peak": 24.0,
    "bioavailability": 1.0,
    "ester_factor": 0.72,
    "default_dose": 100.0,
    "max_safe_dose": 200.0,
    "monitoring": [
      "Total Testosterone",
      "CBC/Hct",
      "AST/ALT",
      "Lipid Profile"
    ],
    "warning_msg": "적혈구 증가(헤마토크릿 상승) 위험이 있어 CBC 추적이 필요합니다.",
    "risk_level": "MEDIUM",
    "desc": "가장 널리 사용하는 주사형 테스토스테론. 1~2주 간격 투여.",
    "desc_en": "Common injectable testosterone ester; typically every 1-2 weeks."
  },
  "Testosterone Cypionate (IM)": {
    "type": "Injection",
    "half_life": 192.0,
    "t_peak": 36.0,
    "bioavailability": 1.0,
    "ester_factor": 0.7,
    "default_dose": 100.0,
    "max_safe_dose": 200.0,
    "monitoring": [
      "Total Testosterone",
      "CBC/Hct",
      "AST/ALT",
      "Lipid Profile"
    ],
    "warning_msg": "과도한 고점(peak) 노출 시 여드름, 기분 변동이 심해질 수 있습니다.",
    "risk_level": "MEDIUM",
    "desc": "반감기가 길어 주사 간격을 늘리기 쉬운 제형.",
    "desc_en": "Longer half-life injectable testosterone formulation."
  },
  "Testosterone Undecanoate (Long-acting IM)": {
    "type": "Injection",
    "half_life": 504.0,
    "t_peak": 168.0,
    "bioavailability": 1.0,
    "ester_factor": 0.63,
    "default_dose": 1000.0,
    "max_safe_dose": 1000.0,
    "monitoring": [
      "Total Testosterone",
      "CBC/Hct",
      "AST/ALT",
      "Lipid Profile"
    ],
    "warning_msg": "장기지속형으로 초기 적정과 주기 관리가 중요합니다.",
    "risk_level": "MEDIUM",
    "desc": "10~14주 간격 유지가 가능한 장기지속형 주사.",
    "desc_en": "Long-acting depot injection, typically every 10-14 weeks."
  },
  "Testosterone Gel 1%": {
    "type": "Transdermal",
    "half_life": 24.0,
    "t_peak": 8.0,
    "bioavailability": 0.12,
    "ester_factor": 1.0,
    "default_dose": 50.0,
    "max_safe_dose": 100.0,
    "monitoring": [
      "Total Testosterone",
      "CBC/Hct",
      "AST/ALT"
    ],
    "warning_msg": "피부 접촉 전파를 피하기 위해 도포 후 충분한 건조와 손 씻기가 필요합니다.",
    "risk_level": "LOW",
    "desc": "매일 도포하는 젤 제형. 농도 변동이 비교적 완만함.",
    "desc_en": "Daily transdermal gel with smoother concentration changes."
  },
  "Testosterone Patch": {
    "type": "Transdermal",
    "half_life": 24.0,
    "t_peak": 10.0,
    "bioavailability": 0.09,
    "ester_factor": 1.0,
    "default_dose": 4.0,
    "max_safe_dose": 8.0,
    "monitoring": [
      "Total Testosterone",
      "CBC/Hct",
      "AST/ALT"
    ],
    "warning_msg": "피부 자극/접촉성 피부염 가능성이 있어 부위 교체가 필요합니다.",
    "risk_level": "LOW",
    "desc": "야간 부착형 패치. 비교적 일정한 혈중 농도 유지.",
    "desc_en": "Patch formulation with relatively steady exposure."
  },
  "Oral Testosterone Undecanoate": {
    "type": "Oral",
    "half_life": 8.0,
    "t_peak": 4.0,
    "bioavailability": 0.07,
    "ester_factor": 0.63,
    "default_dose": 80.0,
    "max_safe_dose": 160.0,
    "monitoring": [
      "Total Testosterone",
      "AST/ALT",
      "Lipid Profile",
      "Blood Pressure"
    ],
    "warning_msg": "식사(지방 함유)와 함께 복용해야 흡수가 안정적입니다.",
    "risk_level": "MEDIUM",
    "desc": "경구 테스토스테론 제형. 식이 조건에 따라 흡수 변동이 큼.",
    "desc_en": "Oral formulation with meal-dependent absorption variability.",
    "metabolism": "CYP3A4_SUBSTRATE"
  }
};

export const SURGERY_TYPES = {
  "흉부 남성화 수술 (Top Surgery)": {
    "risk": "MEDIUM",
    "cessation_weeks": "0-1주",
    "min_hrt_months": 6,
    "desc": "흉부 남성화 수술은 비교적 수술 시간이 짧고 조기 보행이 가능해 중등도 위험군으로 분류합니다.",
    "desc_en": "Top surgery is generally shorter with early ambulation; considered medium risk."
  },
  "자궁/난소 절제술 (Hysterectomy/Oophorectomy)": {
    "risk": "MEDIUM",
    "cessation_weeks": "1-2주",
    "min_hrt_months": 6,
    "desc": "복강경 또는 개복 접근에 따라 위험도가 달라지며, 일반적으로 중등도 위험군으로 관리합니다.",
    "desc_en": "Risk varies by laparoscopic/open approach, generally managed as medium risk."
  },
  "메타이디오플라스티/팔로플라스티": {
    "risk": "HIGH",
    "cessation_weeks": "2-4주",
    "min_hrt_months": 6,
    "desc": "장시간 수술과 재건 범위로 인해 고위험군으로 분류하며, 더 보수적인 중단/재개 계획이 필요할 수 있습니다.",
    "desc_en": "Long operative time and reconstruction scope make this high risk; conservative stop/resume planning is advised."
  },
  "기타 전신마취 수술": {
    "risk": "MEDIUM",
    "cessation_weeks": "2주",
    "desc": "일반적인 전신마취 가이드라인에 따라 수술 2주 전 중단을 권장합니다.",
    "desc_en": "Cessation 2 weeks prior is recommended following general anesthesia guidelines."
  }
} as const;

export const INTERACTION_DB: Record<string, { type: string; potency?: number; desc: string }> = {
  "Grapefruit (자몽)": {
    "type": "CYP3A4_INHIBITOR",
    "potency": 1.3,
    "desc": "테스토스테론 대사 억제로 농도 상승 가능"
  },
  "Ketoconazole (항진균제)": {
    "type": "CYP3A4_INHIBITOR",
    "potency": 1.5,
    "desc": "테스토스테론 대사 억제로 농도 상승 가능"
  },
  "Erythromycin (항생제)": {
    "type": "CYP3A4_INHIBITOR",
    "potency": 1.2,
    "desc": "테스토스테론 대사 억제로 농도 상승 가능"
  },
  "Rifampin (결핵약)": {
    "type": "CYP3A4_INDUCER",
    "potency": 0.5,
    "desc": "테스토스테론 대사 유도로 노출 감소 가능"
  },
  "Carbamazepine (항경련제)": {
    "type": "CYP3A4_INDUCER",
    "potency": 0.7,
    "desc": "테스토스테론 대사 유도로 노출 감소 가능"
  },
  "St. John's Wort (세인트존스워트)": {
    "type": "CYP3A4_INDUCER",
    "potency": 0.8,
    "desc": "테스토스테론 대사 유도로 노출 감소 가능"
  }
};

export const STARTER_PRESETS = [
  {
    "id": "starter_t_inj",
    "label": "T 주사 (100mg/7일)",
    "label_en": "T injection (100 mg / 7 days)",
    "help": "가장 흔한 주사 요법: Testosterone Enanthate 100mg, 주 1회",
    "regimens": [
      {
        "id": "starter_t_inj",
        "drug_name": "Testosterone Enanthate (IM)",
        "route": "Injection",
        "dose_mg": 100.0,
        "interval_days": 7.0
      }
    ]
  },
  {
    "id": "starter_t_gel",
    "label": "T 겔 (50mg/1일)",
    "label_en": "T gel (50 mg / day)",
    "help": "초기 적정용 겔 요법: Testosterone Gel 1% 50mg, 매일 1회",
    "regimens": [
      {
        "id": "starter_t_gel",
        "drug_name": "Testosterone Gel 1%",
        "route": "Transdermal",
        "dose_mg": 50.0,
        "interval_days": 1.0
      }
    ]
  }
] as const;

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
