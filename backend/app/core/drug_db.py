"""
AndroFrame backend drug database.

Transmasculine (testosterone-only) pharmacokinetics and safety thresholds.
Ported from the legacy Streamlit implementation in `legacy/streamlit/data.py`.

Base concentration unit is ng/dL (alternate: nmol/L).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Literal, Optional

RouteName = Literal[
    "Injection",
    "Oral",
    "Transdermal",
    "Sublingual",
    "Anti-Androgen",
    "Progesterone",
    "GnRH-Agonist",
]


@dataclass
class DrugInfo:
    type: RouteName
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

    def __post_init__(self) -> None:
        if not (0 <= self.bioavailability <= 1.0):
            raise ValueError(f"Bioavailability must be between 0 and 1. Got {self.bioavailability}")


# Volume-of-distribution factors per administration route (L/kg scale).
ROUTE_CONSTANTS: Dict[str, float] = {
    "Injection": 117.0,
    "Oral": 12.0,
    "Transdermal": 30.0,
    "Anti-Androgen": 4.0,
    "Sublingual": 12.0,
    "Progesterone": 12.0,
    "GnRH-Agonist": 117.0,
}

# Reference ranges for transmasculine testosterone therapy. All in ng/dL.
GUIDELINES = {
    "TRANSMASC_TARGET": {
        "source": "Transmasculine maintenance target",
        "t_min": 400.0,
        "t_max": 700.0,
    },
    "TRANSMASC_SURGERY": {
        "source": "Transmasculine peri-op helper threshold",
        "t_upper": 700.0,
    },
    "TRANSMASC_SPIKE": {
        "source": "Transmasculine acute spike warning",
        "t_peak_warn": 1000.0,
        "t_peak_critical": 1300.0,
    },
    "LIVER_HEALTH": {"ast_max": 40.0, "alt_max": 40.0, "unit": "U/L"},
}

# Primary analyte profile. Drives units, targets and safety thresholds.
ANALYTE_PROFILE = {
    "display_name": "Testosterone",
    "short_label": "T",
    "base_unit": "ng/dL",
    "alt_unit": "nmol/L",
    "base_to_alt_factor": 0.0347,
    "target_min": GUIDELINES["TRANSMASC_TARGET"]["t_min"],
    "target_max": GUIDELINES["TRANSMASC_TARGET"]["t_max"],
    "surgery_threshold": GUIDELINES["TRANSMASC_SURGERY"]["t_upper"],
    "acute_spike": 1500.0,
    "slope_threshold_per_day": 300.0,
    "peak_warn": GUIDELINES["TRANSMASC_SPIKE"]["t_peak_warn"],
    "peak_critical": GUIDELINES["TRANSMASC_SPIKE"]["t_peak_critical"],
    "trough_warn": 300.0,
    "hct_risk_avg": 700.0,
    "hct_high_avg": 850.0,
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
}

PRIMARY_ROUTE_TYPES: List[str] = ["Injection", "Transdermal", "Oral"]


# Nebido / testosterone undecanoate two-compartment depot parameters (per hour).
NEBIDO_2C_GLOBAL_DEFAULTS = {
    "ka": 0.0018,
    "k10": 0.0006,
    "k12": 0.00035,
    "k21": 0.00025,
    "dose_scale": 0.08,
    "vc_scale": 1.0,
}

NEBIDO_2C_DRUG_PARAMS = {
    "Testosterone Undecanoate (Long-acting IM)": dict(NEBIDO_2C_GLOBAL_DEFAULTS),
}


def _nebido_2c_personal_adjustments(profile: dict | None = None) -> dict:
    """Conservative profile-based multipliers for the depot model."""
    if not isinstance(profile, dict):
        return {}

    out: dict[str, float] = {}
    weight = profile.get("weight")
    if weight is not None:
        try:
            w = float(weight)
            vc_scale = 1.0 + ((w - 70.0) / 70.0) * 0.2
            out["vc_scale"] = max(0.8, min(1.2, vc_scale))
        except (TypeError, ValueError):
            pass

    body_fat = profile.get("body_fat")
    if body_fat is not None:
        try:
            bf = float(body_fat)
            ka_scale = 1.0 - ((bf - 22.0) / 22.0) * 0.08
            out["ka"] = NEBIDO_2C_GLOBAL_DEFAULTS["ka"] * max(0.85, min(1.15, ka_scale))
        except (TypeError, ValueError):
            pass

    return out


def get_nebido_2c_params(
    drug_name: str | None = None,
    profile: dict | None = None,
    overrides: dict | None = None,
) -> dict:
    """Resolve depot parameters: global < drug-specific < profile < explicit overrides."""
    params = dict(NEBIDO_2C_GLOBAL_DEFAULTS)
    if drug_name in NEBIDO_2C_DRUG_PARAMS:
        params.update(NEBIDO_2C_DRUG_PARAMS[drug_name])
    params.update(_nebido_2c_personal_adjustments(profile))
    if isinstance(overrides, dict):
        params.update(overrides)
    return params


def is_depot_undecanoate(drug_name: str, route_type: str | None = None) -> bool:
    """True when the drug should use the two-compartment depot model.

    Only the injectable depot qualifies. The legacy Streamlit build matched on
    the drug name alone, so "Oral Testosterone Undecanoate" was also routed
    through the depot model despite being an oral capsule with completely
    different kinetics; requiring an injection route fixes that.
    """
    if route_type != "Injection":
        return False
    name = str(drug_name).lower()
    return "nebido" in name or "undecanoate" in name


DRUG_DB_RAW: Dict[str, dict] = {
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

SURGERY_TYPES = {
    "흉부 남성화 수술 (Top Surgery)": {
        "risk": "MEDIUM",
        "cessation_weeks": "0-1주",
        "min_hrt_months": 6,
        "desc": "흉부 남성화 수술은 비교적 수술 시간이 짧고 조기 보행이 가능해 중등도 위험군으로 분류합니다.",
        "desc_en": "Top surgery is generally shorter with early ambulation; considered medium risk.",
    },
    "자궁/난소 절제술 (Hysterectomy/Oophorectomy)": {
        "risk": "MEDIUM",
        "cessation_weeks": "1-2주",
        "min_hrt_months": 6,
        "desc": "복강경 또는 개복 접근에 따라 위험도가 달라지며, 일반적으로 중등도 위험군으로 관리합니다.",
        "desc_en": "Risk varies by laparoscopic/open approach, generally managed as medium risk.",
    },
    "메타이디오플라스티/팔로플라스티": {
        "risk": "HIGH",
        "cessation_weeks": "2-4주",
        "min_hrt_months": 6,
        "desc": "장시간 수술과 재건 범위로 인해 고위험군으로 분류하며, 더 보수적인 중단/재개 계획이 필요할 수 있습니다.",
        "desc_en": "Long operative time and reconstruction scope make this high risk; conservative stop/resume planning is advised.",
    },
    "기타 전신마취 수술": {
        "risk": "MEDIUM",
        "cessation_weeks": "2주",
        "desc": "일반적인 전신마취 가이드라인에 따라 수술 2주 전 중단을 권장합니다.",
        "desc_en": "Cessation 2 weeks prior is recommended following general anesthesia guidelines.",
    },
}

INTERACTION_DB = {
    "Grapefruit (자몽)": {"type": "CYP3A4_INHIBITOR", "potency": 1.3, "desc": "테스토스테론 대사 억제로 농도 상승 가능"},
    "Ketoconazole (항진균제)": {"type": "CYP3A4_INHIBITOR", "potency": 1.5, "desc": "테스토스테론 대사 억제로 농도 상승 가능"},
    "Erythromycin (항생제)": {"type": "CYP3A4_INHIBITOR", "potency": 1.2, "desc": "테스토스테론 대사 억제로 농도 상승 가능"},
    "Rifampin (결핵약)": {"type": "CYP3A4_INDUCER", "potency": 0.5, "desc": "테스토스테론 대사 유도로 노출 감소 가능"},
    "Carbamazepine (항경련제)": {"type": "CYP3A4_INDUCER", "potency": 0.7, "desc": "테스토스테론 대사 유도로 노출 감소 가능"},
    "St. John's Wort (세인트존스워트)": {"type": "CYP3A4_INDUCER", "potency": 0.8, "desc": "테스토스테론 대사 유도로 노출 감소 가능"},
}

STARTER_PRESETS = [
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
                "interval_days": 7.0,
            }
        ],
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
                "interval_days": 1.0,
            }
        ],
    },
]


DRUG_DB: Dict[str, DrugInfo] = {name: DrugInfo(**payload) for name, payload in DRUG_DB_RAW.items()}


def get_drug_info(drug_name: str) -> DrugInfo:
    return DRUG_DB[drug_name]


def list_drugs() -> list[tuple[str, DrugInfo]]:
    return list(DRUG_DB.items())


def get_drug_list_by_type(drug_type_label: str) -> list[str]:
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
        "GnRH-Agonist (사춘기 억제제)": "GnRH-Agonist",
    }
    target_type = mapping.get(drug_type_label)
    if not target_type:
        return []
    return [name for name, drug in DRUG_DB.items() if drug.type == target_type]


def get_interaction_list() -> list[str]:
    return list(INTERACTION_DB.keys())


def is_primary_axis_route(route_type: str | None) -> bool:
    return route_type in PRIMARY_ROUTE_TYPES


def is_primary_axis_drug(drug_name: str) -> bool:
    info = DRUG_DB.get(drug_name)
    return bool(info) and is_primary_axis_route(info.type)
