from __future__ import annotations

from app.core.safety import (
    calculate_vte_risk_score,
    is_high_hct_proxy,
    perform_safety_analysis,
    recommend_surgery_timing_days,
    surgery_risk_level,
)
from app.core.units import convert_nmol_to_ng_dl
from app.schemas.common import UnitType
from app.schemas.safety import SafetyRequest, SafetyResponse, SurgeryRecommendation


def _to_base_unit(value: float, unit: str) -> float:
    """Safety thresholds live in ng/dL; convert incoming nmol/L values."""
    if unit == UnitType.NMOL_L.value:
        return convert_nmol_to_ng_dl(value)
    return value


def analyze(request: SafetyRequest) -> SafetyResponse:
    unit = request.unit if isinstance(request.unit, str) else request.unit.value
    summary = request.summary

    peak = _to_base_unit(summary.peak, unit)
    trough = _to_base_unit(summary.trough, unit)
    average = _to_base_unit(summary.average, unit)
    max_slope = _to_base_unit(summary.max_slope, unit)

    profile = request.profile
    checklist = request.checklist
    routes = [route if isinstance(route, str) else route.value for route in request.routes]

    result = perform_safety_analysis(
        drug_names=request.drug_names,
        routes=routes,
        age=profile.age,
        weight_kg=profile.weight_kg,
        height_cm=profile.height_cm,
        ast=profile.ast if profile.ast is not None else 20.0,
        alt=profile.alt if profile.alt is not None else 20.0,
        peak=peak,
        trough=trough,
        average=average,
        max_slope=max_slope,
        fluctuation=summary.fluctuation,
        is_smoker=checklist.is_smoker,
        history_vte=checklist.history_vte,
        hct=request.hct,
        hb=request.hb,
        has_uterus_ovaries=checklist.has_uterus_ovaries,
        recent_bleeding=checklist.recent_bleeding,
        first_hrt_date=profile.first_hrt_date,
        other_meds=checklist.selected_interactors,
        today=request.today,
    )

    surgery = None
    if request.surgery_type:
        risk = surgery_risk_level(request.surgery_type)
        has_oral_primary = "Oral" in routes
        score, band = calculate_vte_risk_score(
            age=profile.age,
            weight_kg=profile.weight_kg,
            height_cm=profile.height_cm,
            is_smoker=checklist.is_smoker,
            history_vte=checklist.history_vte,
            surgery_risk_level=risk,
            has_oral_primary=has_oral_primary,
            avg_level=average,
            peak_level=peak,
        )
        high_hct = is_high_hct_proxy(average) or result["hct_evaluation"]["level"] != "NORMAL"
        stop_days, resume_days = recommend_surgery_timing_days(
            vte_score=score,
            surgery_risk_level=risk,
            anesthesia_is_general=request.anesthesia_is_general,
            has_oral_primary=has_oral_primary,
            high_hct_risk=high_hct,
        )
        surgery = SurgeryRecommendation(
            vte_score=score,
            vte_band=band,
            stop_days_before=stop_days,
            resume_days_after=resume_days,
            surgery_risk_level=risk,
        )

    return SafetyResponse(**result, surgery=surgery)
