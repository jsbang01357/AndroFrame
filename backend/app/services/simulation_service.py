from __future__ import annotations

from app.core.drug_db import DRUG_DB, list_drugs
from app.core.metrics import summary
from app.core.pk import HormoneAnalyzer, regimen_to_legacy_dict
from app.core.units import convert_ng_dl_to_nmol
from app.schemas.profile import PatientProfile
from app.schemas.simulation import SimulationRequest, SimulationResponse, SimulationSummary


def _build_analyzer(profile: PatientProfile) -> HormoneAnalyzer:
    return HormoneAnalyzer(
        user_weight=profile.weight_kg,
        user_age=profile.age,
        ast=profile.ast or 20.0,
        alt=profile.alt or 20.0,
        body_fat=profile.body_fat_percent or 22.0,
        user_height=profile.height_cm,
    )


def simulate(request: SimulationRequest) -> SimulationResponse:
    analyzer = _build_analyzer(request.profile)
    schedule = [regimen_to_legacy_dict(regimen) for regimen in request.regimens]
    t_days, concentration_ng_dl_raw = analyzer.simulate_schedule(
        schedule,
        days=request.days,
        resolution=request.resolution,
        calibration_factors=request.calibration_factors,
        stop_day=request.stop_day,
        resume_day=request.resume_day,
    )
    t_list = [float(value) for value in t_days.tolist()]
    ng_dl_list = [float(value) for value in concentration_ng_dl_raw.tolist()]
    base_summary = summary(ng_dl_list, t_list)

    nmol_list = None
    nmol_summary = None
    if request.unit == "nmol/L":
        nmol_list = [convert_ng_dl_to_nmol(value) for value in ng_dl_list]
        nmol_summary = SimulationSummary(**summary(nmol_list, t_list))

    return SimulationResponse(
        t_days=t_list,
        concentration_ng_dl=ng_dl_list,
        concentration_nmol_l=nmol_list,
        summary=SimulationSummary(**base_summary),
        summary_nmol_l=nmol_summary,
    )


def list_drug_payloads() -> list[dict]:
    payloads = []
    for name, info in list_drugs():
        payloads.append(
            {
                "name": name,
                "route": info.type,
                "default_dose_mg": info.default_dose,
                "max_safe_dose_mg": info.max_safe_dose,
                "risk_level": info.risk_level,
                "description": info.desc,
                "description_en": info.desc_en,
            }
        )
    return payloads


def ensure_drug_names(regimens: list) -> None:
    unknown = [regimen.drug_name for regimen in regimens if regimen.drug_name not in DRUG_DB]
    if unknown:
        raise ValueError(f"Unknown drug names: {', '.join(sorted(set(unknown)))}")
