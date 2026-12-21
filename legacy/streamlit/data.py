"""
AndroFrame Data Module
- Transmasculine-focused pharmacokinetics and safety thresholds.
"""

from dataclasses import dataclass
from typing import List, Literal, Optional, Dict

@dataclass
class DrugInfo:
    type: Literal["Injection", "Oral", "Transdermal", "Sublingual", "Anti-Androgen", "Progesterone", "GnRH-Agonist"]
    half_life: float
    t_peak: float
    bioavailability: float
    ester_factor: float
    default_dose: float
    max_safe_dose: float
    monitoring: List[str]
    warning_msg: str
    risk_level: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    desc: str
    desc_en: Optional[str] = None
    metabolism: Optional[str] = None

    def __post_init__(self):
        if not (0 <= self.bioavailability <= 1.0):
            raise ValueError(f"Bioavailability must be between 0 and 1. Got {self.bioavailability}")

# -----------------------------------------------------------------------------
# 0. Pharmacokinetics Constants (Volume of Distribution Factors)
# -----------------------------------------------------------------------------
ROUTE_CONSTANTS = {
    "Injection": 117.0,     # Depot 효과
    "Oral": 12.0,           # First-pass 고려
    "Transdermal": 30.0,    # 젤/패치
    "Anti-Androgen": 4.0,
    "Sublingual": 12.0,
    "Progesterone": 12.0,   # 경구 프로게스테론 (First-pass 고려)
    "GnRH-Agonist": 117.0   # Depot 주사제와 유사한 Vd 설정
}

# -----------------------------------------------------------------------------
# 1. Guideline & Reference Ranges (Transmasculine, T-only)
# -----------------------------------------------------------------------------
GUIDELINES = {
    "TRANSMASC_TARGET": {
        "source": "Transmasculine maintenance target",
        "t_min": 400.0,  # ng/dL
        "t_max": 700.0,  # ng/dL
    },
    "TRANSMASC_SURGERY": {
        "source": "Transmasculine peri-op helper threshold",
        "t_upper": 700.0,  # ng/dL
    },
    "TRANSMASC_SPIKE": {
        "source": "Transmasculine acute spike warning",
        "t_peak_warn": 1000.0,  # ng/dL
        "t_peak_critical": 1300.0,  # ng/dL
    },
    "LIVER_HEALTH": {
        "ast_max": 40.0,
        "alt_max": 40.0,
        "unit": "U/L"
    }
}

# -----------------------------------------------------------------------------
# 1-1. Therapy Context (Primary Axis Abstraction)
# -----------------------------------------------------------------------------
# NOTE:
# - Step 4부터 transmasculine 모델을 기본값으로 사용합니다.
ACTIVE_THERAPY_MODEL = "transmasculine"

THERAPY_MODELS = {
    "transmasculine": {
        "primary_routes": ["Injection", "Transdermal", "Oral"],
        "analyte": {
            "display_name": "Testosterone",
            "short_label": "T",
            "base_unit": "ng/dL",
            "alt_unit": "nmol/L",
            "base_to_alt_factor": 0.0347,
            # legacy key names are kept for compatibility with existing plotting/safety code paths
            "target_min_pg": GUIDELINES["TRANSMASC_TARGET"]["t_min"],
            "target_max_pg": GUIDELINES["TRANSMASC_TARGET"]["t_max"],
            "surgery_threshold_pg": GUIDELINES["TRANSMASC_SURGERY"]["t_upper"],
            "acute_spike_pg": 1500.0,
            "slope_threshold_pg_per_day": 300.0,
            "peak_warn": GUIDELINES["TRANSMASC_SPIKE"]["t_peak_warn"],
            "peak_critical": GUIDELINES["TRANSMASC_SPIKE"]["t_peak_critical"],
            "trough_warn": 300.0,
            "hct_risk_avg": 700.0,
            "hct_high_avg": 850.0,
            # direct hematology thresholds (clinical-practice style guidance)
            "hct_warn_fraction": 0.50,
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
            "rmse_good": 150.0,
        },
    },
}


def get_active_therapy_model():
    return ACTIVE_THERAPY_MODEL


def get_primary_axis_profile():
    model = THERAPY_MODELS.get(get_active_therapy_model(), THERAPY_MODELS["transmasculine"])
    return model["analyte"]


def get_primary_route_types():
    model = THERAPY_MODELS.get(get_active_therapy_model(), THERAPY_MODELS["transmasculine"])
    return list(model.get("primary_routes", []))


def get_primary_unit_options():
    profile = get_primary_axis_profile()
    return [profile["base_unit"], profile["alt_unit"]]


def is_primary_axis_route(route_type):
    return route_type in get_primary_route_types()


def is_primary_axis_drug(drug_name):
    if drug_name not in DRUG_DB:
        return False
    return is_primary_axis_route(DRUG_DB[drug_name].type)


# -----------------------------------------------------------------------------
# 1-2. Specialized PK Models (Nebido 2-Compartment)
# -----------------------------------------------------------------------------
# All units are per hour (1/hr) unless stated otherwise.
# - ka: depot -> central absorption
# - k10: elimination from central
# - k12/k21: central <-> peripheral transfer
# - dose_scale: effective converted-dose scale (dimensionless)
# - vc_scale: central volume scale (dimensionless)
NEBIDO_2C_GLOBAL_DEFAULTS = {
    "ka": 0.0018,
    "k10": 0.0006,
    "k12": 0.00035,
    "k21": 0.00025,
    "dose_scale": 0.08,
    "vc_scale": 1.0,
}

# Drug-specific overrides keyed by drug name in DRUG_DB.
NEBIDO_2C_DRUG_PARAMS = {
    "Testosterone Undecanoate (Long-acting IM)": {
        # Keep explicit override even if same as global defaults.
        "ka": 0.0018,
        "k10": 0.0006,
        "k12": 0.00035,
        "k21": 0.00025,
        "dose_scale": 0.08,
        "vc_scale": 1.0,
    }
}


def _nebido_2c_personal_adjustments(profile=None):
    """Return profile-based 2-comp adjustments (dimensionless multipliers/additions).

    profile keys (optional): weight, age, body_fat.
    This is intentionally conservative; hard clinical tuning should be data-driven.
    """
    if not isinstance(profile, dict):
        return {}

    out = {}
    weight = profile.get("weight")
    if weight is not None:
        try:
            w = float(weight)
            # Higher body mass -> larger effective central volume tendency
            # +/-20% cap to avoid unstable overfitting.
            vc_scale = 1.0 + ((w - 70.0) / 70.0) * 0.2
            out["vc_scale"] = max(0.8, min(1.2, vc_scale))
        except (TypeError, ValueError):
            pass

    body_fat = profile.get("body_fat")
    if body_fat is not None:
        try:
            bf = float(body_fat)
            # Slightly slower depot absorption with higher body-fat.
            ka_scale = 1.0 - ((bf - 22.0) / 22.0) * 0.08
            out["ka"] = NEBIDO_2C_GLOBAL_DEFAULTS["ka"] * max(0.85, min(1.15, ka_scale))
        except (TypeError, ValueError):
            pass

    return out


def get_nebido_2c_params(drug_name=None, profile=None, overrides=None):
    """Resolve Nebido 2-comp parameters with precedence:
    global defaults < drug-specific < profile-based < explicit overrides.
    """
    params = dict(NEBIDO_2C_GLOBAL_DEFAULTS)
    if drug_name in NEBIDO_2C_DRUG_PARAMS:
        params.update(NEBIDO_2C_DRUG_PARAMS[drug_name])
    params.update(_nebido_2c_personal_adjustments(profile))
    if isinstance(overrides, dict):
        params.update(overrides)
    return params

# -----------------------------------------------------------------------------
# 2. Drug Database (Pharmacokinetics)
# -----------------------------------------------------------------------------
# Key Terms:
# - type: administration route (affects absorption model)
# - half_life: elimination half-life in hours (t1/2)
# - t_peak: time to reach peak concentration (hours)
# - bioavailability: F (fraction of dose reaching systemic circulation)
# - ester_factor: molecular weight ratio (active hormone / ester molecule)
# - risk_level: Safety flag (LOW, MEDIUM, HIGH, CRITICAL)

DRUG_DB_RAW = {
    "Testosterone Enanthate (IM)": {
        "type": "Injection",
        "half_life": 120.0,
        "t_peak": 24.0,
        "bioavailability": 1.0,
        "ester_factor": 0.72,
        "default_dose": 100.0,
        "max_safe_dose": 200.0,
        "monitoring": ["Total Testosterone", "CBC/Hct", "AST/ALT", "Lipid Profile"],
        "warning_msg": "적혈구 증가(헤마토크릿 상승) 위험이 있어 CBC 추적이 필요합니다.",
        "risk_level": "MEDIUM",
        "desc": "가장 널리 사용하는 주사형 테스토스테론. 1~2주 간격 투여.",
        "desc_en": "Common injectable testosterone ester; typically every 1-2 weeks.",
    },
    "Testosterone Cypionate (IM)": {
        "type": "Injection",
        "half_life": 192.0,
        "t_peak": 36.0,
        "bioavailability": 1.0,
        "ester_factor": 0.70,
        "default_dose": 100.0,
        "max_safe_dose": 200.0,
        "monitoring": ["Total Testosterone", "CBC/Hct", "AST/ALT", "Lipid Profile"],
        "warning_msg": "과도한 고점(peak) 노출 시 여드름, 기분 변동이 심해질 수 있습니다.",
        "risk_level": "MEDIUM",
        "desc": "반감기가 길어 주사 간격을 늘리기 쉬운 제형.",
        "desc_en": "Longer half-life injectable testosterone formulation.",
    },
    "Testosterone Undecanoate (Long-acting IM)": {
        "type": "Injection",
        "half_life": 504.0,
        "t_peak": 168.0,
        "bioavailability": 1.0,
        "ester_factor": 0.63,
        "default_dose": 1000.0,
        "max_safe_dose": 1000.0,
        "monitoring": ["Total Testosterone", "CBC/Hct", "AST/ALT", "Lipid Profile"],
        "warning_msg": "장기지속형으로 초기 적정과 주기 관리가 중요합니다.",
        "risk_level": "MEDIUM",
        "desc": "10~14주 간격 유지가 가능한 장기지속형 주사.",
        "desc_en": "Long-acting depot injection, typically every 10-14 weeks.",
    },
    "Testosterone Gel 1%": {
        "type": "Transdermal",
        "half_life": 24.0,
        "t_peak": 8.0,
        "bioavailability": 0.12,
        "ester_factor": 1.0,
        "default_dose": 50.0,
        "max_safe_dose": 100.0,
        "monitoring": ["Total Testosterone", "CBC/Hct", "AST/ALT"],
        "warning_msg": "피부 접촉 전파를 피하기 위해 도포 후 충분한 건조와 손 씻기가 필요합니다.",
        "risk_level": "LOW",
        "desc": "매일 도포하는 젤 제형. 농도 변동이 비교적 완만함.",
        "desc_en": "Daily transdermal gel with smoother concentration changes.",
    },
    "Testosterone Patch": {
        "type": "Transdermal",
        "half_life": 24.0,
        "t_peak": 10.0,
        "bioavailability": 0.09,
        "ester_factor": 1.0,
        "default_dose": 4.0,
        "max_safe_dose": 8.0,
        "monitoring": ["Total Testosterone", "CBC/Hct", "AST/ALT"],
        "warning_msg": "피부 자극/접촉성 피부염 가능성이 있어 부위 교체가 필요합니다.",
        "risk_level": "LOW",
        "desc": "야간 부착형 패치. 비교적 일정한 혈중 농도 유지.",
        "desc_en": "Patch formulation with relatively steady exposure.",
    },
    "Oral Testosterone Undecanoate": {
        "type": "Oral",
        "half_life": 8.0,
        "t_peak": 4.0,
        "bioavailability": 0.07,
        "ester_factor": 0.63,
        "default_dose": 80.0,
        "max_safe_dose": 160.0,
        "monitoring": ["Total Testosterone", "AST/ALT", "Lipid Profile", "Blood Pressure"],
        "warning_msg": "식사(지방 함유)와 함께 복용해야 흡수가 안정적입니다.",
        "risk_level": "MEDIUM",
        "desc": "경구 테스토스테론 제형. 식이 조건에 따라 흡수 변동이 큼.",
        "desc_en": "Oral formulation with meal-dependent absorption variability.",
        "metabolism": "CYP3A4_SUBSTRATE",
    },
}

def get_active_drug_db_raw():
    # T-only edition: always return transmasculine drug table.
    return DRUG_DB_RAW

# Pydantic 모델을 사용하여 데이터 유효성 검사 및 객체화
DRUG_DB: Dict[str, DrugInfo] = {name: DrugInfo(**item) for name, item in get_active_drug_db_raw().items()}

# -----------------------------------------------------------------------------
# 4. Surgery Specific Guidelines
# -----------------------------------------------------------------------------
SURGERY_TYPES = {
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
}

# -----------------------------------------------------------------------------
# 4. Helper Functions for Main UI
# -----------------------------------------------------------------------------
def get_default_demo_schedule():
    return [
        {"name": "Testosterone Enanthate (IM)", "type": "Injection", "dose": 100.0, "interval": 7.0, "id": "demo_t_inj"}
    ]


def get_starter_presets():
    return [
        {
            "label": "💉 T 주사 (100mg/7일)",
            "help": "가장 흔한 주사 요법: Testosterone Enanthate 100mg, 주 1회",
            "toast": "✅ T 주사 입문 세트가 적용되었습니다.",
            "icon": "💉",
            "schedule": [
                {"name": "Testosterone Enanthate (IM)", "type": "Injection", "dose": 100.0, "interval": 7.0, "id": "starter_t_inj"}
            ],
        },
        {
            "label": "🧴 T 겔 (50mg/1일)",
            "help": "초기 적정용 겔 요법: Testosterone Gel 1% 50mg, 매일 1회",
            "toast": "✅ T 겔 입문 세트가 적용되었습니다.",
            "icon": "🧴",
            "schedule": [
                {"name": "Testosterone Gel 1%", "type": "Transdermal", "dose": 50.0, "interval": 1.0, "id": "starter_t_gel"}
            ],
        },
    ]


def get_drug_list_by_type(drug_type_label):
    """
    UI의 Selectbox에서 선택한 제형(Label)에 맞는 약물 이름 리스트를 반환
    Input: "Injection (주사)" -> Output: ["Testosterone Enanthate (IM)", ...]
    """
    mapping = {
        "Injection": "Injection",
        "Oral": "Oral",
        "Transdermal": "Transdermal",
        "Sublingual": "Sublingual",
        "Anti-Androgen": "Anti-Androgen",
        "Progesterone": "Progesterone",
        "GnRH-Agonist": "GnRH-Agonist",
        "Injection (주사)": "Injection",
        "Oral (경구)": "Oral",
        "Transdermal (패치/젤)": "Transdermal",
        "Sublingual (설하)": "Sublingual",
        "Anti-Androgen (항안드로겐)": "Anti-Androgen",
        "Progesterone (프로게스테론)": "Progesterone",
        "GnRH-Agonist (사춘기 억제제)": "GnRH-Agonist"
    }
    target_type = mapping.get(drug_type_label)
    
    if not target_type:
        return []
    
    return [name for name, drug in DRUG_DB.items() if drug.type == target_type]

# -----------------------------------------------------------------------------
# 5. Drug Interaction Database
# -----------------------------------------------------------------------------
INTERACTION_DB = {
    # [CYP3A4 Inhibitors] -> testosterone exposure increase risk
    "Grapefruit (자몽)": {"type": "CYP3A4_INHIBITOR", "potency": 1.3, "desc": "테스토스테론 대사 억제로 농도 상승 가능"},
    "Ketoconazole (항진균제)": {"type": "CYP3A4_INHIBITOR", "potency": 1.5, "desc": "테스토스테론 대사 억제로 농도 상승 가능"},
    "Erythromycin (항생제)": {"type": "CYP3A4_INHIBITOR", "potency": 1.2, "desc": "테스토스테론 대사 억제로 농도 상승 가능"},
    
    # [CYP3A4 Inducers] -> testosterone exposure decrease risk
    "Rifampin (결핵약)": {"type": "CYP3A4_INDUCER", "potency": 0.5, "desc": "테스토스테론 대사 유도로 노출 감소 가능"},
    "Carbamazepine (항경련제)": {"type": "CYP3A4_INDUCER", "potency": 0.7, "desc": "테스토스테론 대사 유도로 노출 감소 가능"},
    "St. John's Wort (세인트존스워트)": {"type": "CYP3A4_INDUCER", "potency": 0.8, "desc": "테스토스테론 대사 유도로 노출 감소 가능"},
}

SPECIAL_INTERACTION_DB = {
    # Special-case section (not shown by default in transmasc build)
    "ACE Inhibitors (혈압약)": {"type": "K_SPARING", "desc": "스피로노락톤 병용 시 고칼륨혈증 위험 증가"},
    "NSAIDs (진통제 - 장기복용)": {"type": "RENAL_STRESS", "desc": "신장 기능 저하 시 칼륨 배설 감소 가능성"},
}


def get_interaction_list(include_special=False):
    meds = list(INTERACTION_DB.keys())
    if include_special:
        meds.extend(list(SPECIAL_INTERACTION_DB.keys()))
    return meds
