"""Transmasculine safety rule engine.

Ported from `legacy/streamlit/utils.py`. All concentrations are handled in the
analyte base unit (ng/dL); callers convert before calling in.

These rules are decision support only: they never replace clinician judgement,
and message keys are resolved to text by the client.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Literal

from app.core.drug_db import ANALYTE_PROFILE, DRUG_DB, INTERACTION_DB, SURGERY_TYPES

RiskLevel = Literal["MEDIUM", "HIGH", "CRITICAL"]
HctLevel = Literal["NORMAL", "HIGH", "CRITICAL"]

BASE_UNIT = ANALYTE_PROFILE["base_unit"]
TARGET_MIN = ANALYTE_PROFILE["target_min"]
TARGET_MAX = ANALYTE_PROFILE["target_max"]
PEAK_WARN = ANALYTE_PROFILE["peak_warn"]
PEAK_CRITICAL = ANALYTE_PROFILE["peak_critical"]
TROUGH_WARN = ANALYTE_PROFILE["trough_warn"]
HCT_RISK_AVG = ANALYTE_PROFILE["hct_risk_avg"]
HCT_HIGH_AVG = ANALYTE_PROFILE["hct_high_avg"]
HCT_WARN_FRACTION = ANALYTE_PROFILE["hct_warn_fraction"]
HCT_CRITICAL_FRACTION = ANALYTE_PROFILE["hct_critical_fraction"]
HB_WARN = ANALYTE_PROFILE["hb_warn_g_dl"]
HB_CRITICAL = ANALYTE_PROFILE["hb_critical_g_dl"]
INJ_FLUCT_WARN = ANALYTE_PROFILE["injection_fluct_warn_pct"]
SLOPE_THRESHOLD = ANALYTE_PROFILE["slope_threshold_per_day"]
BONE_RISK_TROUGH = 200.0


@dataclass
class RiskFinding:
    level: RiskLevel
    code: str
    params: dict[str, float | int | str] = field(default_factory=dict)


def check_slope_risk(slope: float, current_conc: float) -> bool:
    """True when the rate of change is clinically notable.

    Absolute rule: more than `slope_threshold_per_day` ng/dL per day.
    Relative rule: more than 35% of the current concentration per day, which
    catches swings that feel large at a low baseline.
    """
    if abs(slope) > SLOPE_THRESHOLD:
        return True
    if current_conc > 0:
        return (abs(slope) / current_conc) > 0.35
    return False


def calculate_vte_risk_score(
    *,
    age: int,
    weight_kg: float,
    height_cm: float,
    is_smoker: bool,
    history_vte: bool,
    surgery_risk_level: str | None,
    has_oral_primary: bool,
    avg_level: float | None = None,
    peak_level: float | None = None,
) -> tuple[int, str]:
    """Simple additive VTE score. Returns (score, band)."""
    score = 0

    bmi = weight_kg / ((height_cm / 100) ** 2) if height_cm > 0 else 0.0
    if bmi >= 30:
        score += 2
    elif bmi >= 25:
        score += 1

    if is_smoker:
        score += 2

    if age >= 60:
        score += 2
    elif age >= 45:
        score += 1

    if history_vte:
        score += 3

    score += {"HIGH": 3, "MEDIUM": 2, "LOW": 1}.get(surgery_risk_level or "", 0)

    if has_oral_primary:
        score += 1

    if avg_level is not None:
        if avg_level >= HCT_HIGH_AVG:
            score += 2
        elif avg_level >= HCT_RISK_AVG:
            score += 1
    if peak_level is not None and peak_level >= PEAK_WARN:
        score += 1

    if score <= 3:
        band = "LOW"
    elif score <= 5:
        band = "MODERATE"
    elif score <= 7:
        band = "HIGH"
    else:
        band = "VERY_HIGH"
    return score, band


def recommend_surgery_timing_days(
    *,
    vte_score: int,
    surgery_risk_level: str | None,
    anesthesia_is_general: bool,
    has_oral_primary: bool,
    high_hct_risk: bool = False,
) -> tuple[int, int]:
    """Return (stop_days_before_surgery, resume_days_after_surgery)."""
    stop_days = 0
    if surgery_risk_level == "HIGH" or vte_score >= 7 or high_hct_risk:
        stop_days = ANALYTE_PROFILE["surgery_stop_high_days"]
    elif vte_score >= 5 or anesthesia_is_general:
        stop_days = ANALYTE_PROFILE["surgery_stop_moderate_days"]

    if has_oral_primary and vte_score >= 4:
        stop_days = max(stop_days, 5)

    resume_days = (
        ANALYTE_PROFILE["surgery_resume_general_days"]
        if anesthesia_is_general
        else ANALYTE_PROFILE["surgery_resume_default_days"]
    )
    if surgery_risk_level == "HIGH":
        resume_days = max(resume_days, ANALYTE_PROFILE["surgery_resume_high_days"])
    if vte_score >= 7 or high_hct_risk:
        resume_days = max(resume_days, ANALYTE_PROFILE["surgery_resume_very_high_days"])

    return int(stop_days), int(resume_days)


def is_high_hct_proxy(avg_level: float | None) -> bool:
    if avg_level is None:
        return False
    return float(avg_level) >= HCT_RISK_AVG


def evaluate_hct_hb_risk(
    *,
    hct: float | None = None,
    hb: float | None = None,
    avg_level: float | None = None,
    peak_level: float | None = None,
    trough_level: float | None = None,
    fluctuation: float = 0.0,
    has_injection: bool = False,
) -> dict:
    """Combine measured Hct/Hb with testosterone-exposure proxies.

    Measured labs win over the proxy; the proxy only raises the level when no
    measured value already did.
    """
    level: HctLevel = "NORMAL"
    reasons: list[str] = []

    if hct is not None:
        if hct >= HCT_CRITICAL_FRACTION:
            level = "CRITICAL"
            reasons.append(f"Hct {hct:.2f} >= {HCT_CRITICAL_FRACTION:.2f}")
        elif hct >= HCT_WARN_FRACTION:
            level = "HIGH"
            reasons.append(f"Hct {hct:.2f} >= {HCT_WARN_FRACTION:.2f}")

    if hb is not None:
        if hb >= HB_CRITICAL:
            level = "CRITICAL"
            reasons.append(f"Hb {hb:.1f} >= {HB_CRITICAL:.1f} g/dL")
        elif hb >= HB_WARN and level != "CRITICAL":
            level = "HIGH"
            reasons.append(f"Hb {hb:.1f} >= {HB_WARN:.1f} g/dL")

    proxy_flag = False
    if avg_level is not None:
        if avg_level >= HCT_HIGH_AVG:
            proxy_flag = True
            if level == "NORMAL":
                level = "CRITICAL"
            reasons.append(f"T avg {avg_level:.0f} >= {HCT_HIGH_AVG:.0f} {BASE_UNIT}")
        elif avg_level >= HCT_RISK_AVG and level == "NORMAL":
            proxy_flag = True
            level = "HIGH"
            reasons.append(f"T avg {avg_level:.0f} >= {HCT_RISK_AVG:.0f} {BASE_UNIT}")

    injection_variability = bool(
        has_injection
        and (
            fluctuation >= INJ_FLUCT_WARN
            or (
                peak_level is not None
                and trough_level is not None
                and peak_level >= PEAK_WARN
                and trough_level <= TROUGH_WARN
            )
        )
    )

    return {
        "level": level,
        "reasons": reasons,
        "hct": hct,
        "hb": hb,
        "proxy_flag": proxy_flag,
        "measured": hct is not None or hb is not None,
        "injection_variability": injection_variability,
        "thresholds": {
            "hct_warn": HCT_WARN_FRACTION,
            "hct_critical": HCT_CRITICAL_FRACTION,
            "hb_warn": HB_WARN,
            "hb_critical": HB_CRITICAL,
        },
    }


def check_drug_interactions(drug_names: list[str], other_meds: list[str]) -> list[RiskFinding]:
    """Flag CYP3A4 interactions against CYP3A4-substrate formulations."""
    findings: list[RiskFinding] = []
    substrates = [
        name
        for name in drug_names
        if name in DRUG_DB and DRUG_DB[name].metabolism == "CYP3A4_SUBSTRATE"
    ]
    if not substrates:
        return findings

    for med in other_meds:
        entry = INTERACTION_DB.get(med)
        if not entry:
            continue
        if entry["type"] == "CYP3A4_INHIBITOR":
            findings.append(
                RiskFinding(
                    level="HIGH" if entry.get("potency", 1.0) >= 1.4 else "MEDIUM",
                    code="interaction_cyp3a4_inhibitor",
                    params={"med": med, "drugs": ", ".join(substrates), "desc": entry["desc"]},
                )
            )
        elif entry["type"] == "CYP3A4_INDUCER":
            findings.append(
                RiskFinding(
                    level="MEDIUM",
                    code="interaction_cyp3a4_inducer",
                    params={"med": med, "drugs": ", ".join(substrates), "desc": entry["desc"]},
                )
            )
    return findings


def months_between(first_hrt_date: date | None, today: date | None = None) -> float | None:
    if first_hrt_date is None:
        return None
    today = today or date.today()
    return max(0.0, (today - first_hrt_date).days / 30.44)


def perform_safety_analysis(
    *,
    drug_names: list[str],
    routes: list[str],
    age: int,
    weight_kg: float,
    height_cm: float,
    ast: float = 20.0,
    alt: float = 20.0,
    peak: float,
    trough: float,
    average: float,
    max_slope: float,
    fluctuation: float = 0.0,
    is_smoker: bool = False,
    history_vte: bool = False,
    hct: float | None = None,
    hb: float | None = None,
    has_uterus_ovaries: bool = False,
    recent_bleeding: bool = False,
    first_hrt_date: date | None = None,
    other_meds: list[str] | None = None,
    today: date | None = None,
) -> dict:
    """Run the full rule set. Concentrations must be in ng/dL."""
    findings: list[RiskFinding] = []
    bmi = weight_kg / ((height_cm / 100) ** 2) if height_cm > 0 else 0.0
    has_injection = any(str(route).startswith("Injection") for route in routes)
    is_slope_risky = check_slope_risk(max_slope, max(average, 1e-6))

    # Peak exposure
    if peak > PEAK_CRITICAL:
        findings.append(RiskFinding("CRITICAL", "risk_t_peak_high", {"limit": int(PEAK_CRITICAL), "unit": BASE_UNIT}))
    elif peak > PEAK_WARN:
        findings.append(RiskFinding("HIGH", "risk_t_peak_high", {"limit": int(PEAK_WARN), "unit": BASE_UNIT}))

    # Erythrocytosis from average exposure
    if average > HCT_HIGH_AVG:
        findings.append(RiskFinding("CRITICAL", "risk_t_polycythemia"))
    elif average > HCT_RISK_AVG:
        findings.append(RiskFinding("HIGH", "risk_t_polycythemia"))

    if is_smoker and age >= 40 and peak > TARGET_MAX:
        findings.append(RiskFinding("HIGH", "risk_t_cardiometabolic"))

    if history_vte and peak > TARGET_MAX:
        findings.append(RiskFinding("HIGH", "risk_t_vte_history"))

    if trough < TROUGH_WARN or is_slope_risky:
        reasons: list[str] = []
        if trough < TROUGH_WARN:
            reasons.append("reason_low_trough_t")
        if is_slope_risky:
            reasons.append("reason_high_slope")
        findings.append(RiskFinding("MEDIUM", "risk_mood_swing", {"reasons": ",".join(reasons)}))

    # Measured Hct/Hb
    hct_eval = evaluate_hct_hb_risk(
        hct=hct,
        hb=hb,
        avg_level=average,
        peak_level=peak,
        trough_level=trough,
        fluctuation=fluctuation,
        has_injection=has_injection,
    )
    summary = "; ".join(hct_eval["reasons"])
    if hct_eval["level"] == "CRITICAL":
        findings.append(RiskFinding("CRITICAL", "risk_hct_direct_critical", {"summary": summary}))
    elif hct_eval["level"] == "HIGH":
        findings.append(RiskFinding("HIGH", "risk_hct_direct_high", {"summary": summary}))
    if hct_eval["injection_variability"]:
        findings.append(RiskFinding("MEDIUM", "risk_hct_injection_hint"))

    # Side-effect profile with follow-up actions
    if bmi >= 30 and (peak > PEAK_WARN or average > TARGET_MAX):
        findings.append(RiskFinding("HIGH", "risk_t_sleep_apnea"))

    if average > TARGET_MAX or peak > PEAK_WARN or bmi >= 27:
        findings.append(RiskFinding("MEDIUM", "risk_t_bp_weight_lipid"))

    if peak > PEAK_WARN or fluctuation >= INJ_FLUCT_WARN:
        findings.append(RiskFinding("MEDIUM", "risk_t_acne_management"))

    if any("gel" in str(name).lower() for name in drug_names):
        findings.append(RiskFinding("MEDIUM", "risk_t_gel_secondary_exposure"))

    # Reproductive guidance
    if has_uterus_ovaries:
        findings.append(RiskFinding("MEDIUM", "risk_repro_not_contraception"))
        months = months_between(first_hrt_date, today)
        if months is not None and recent_bleeding:
            if months >= 6.0:
                findings.append(RiskFinding("HIGH", "risk_repro_bleeding_persist", {"months": int(months)}))
            else:
                findings.append(RiskFinding("MEDIUM", "risk_repro_bleeding_early", {"months": int(months)}))

    if ast > 40 or alt > 40:
        findings.append(RiskFinding("HIGH", "liver_risk", {"ast": ast, "alt": alt}))

    findings.extend(check_drug_interactions(drug_names, other_meds or []))

    # Range assessment
    if TARGET_MIN <= average <= TARGET_MAX:
        range_status = {"type": "success", "code": "monotherapy_t_in_range"}
    elif average < TARGET_MIN:
        range_status = {"type": "warning", "code": "monotherapy_t_low"}
    elif average > (TARGET_MAX + 150):
        range_status = {"type": "warning", "code": "monotherapy_t_high"}
    else:
        range_status = None

    monitoring: list[str] = []
    for name in drug_names:
        info = DRUG_DB.get(name)
        if info:
            for item in info.monitoring:
                if item not in monitoring:
                    monitoring.append(item)

    return {
        "risks": [{"level": f.level, "code": f.code, "params": f.params} for f in findings],
        "range_status": range_status,
        "bone_risk": trough < BONE_RISK_TROUGH,
        "hct_evaluation": hct_eval,
        "monitoring": monitoring,
        "bmi": round(bmi, 1),
    }


def surgery_risk_level(surgery_type: str | None) -> str | None:
    entry = SURGERY_TYPES.get(surgery_type or "")
    return entry["risk"] if entry else None
