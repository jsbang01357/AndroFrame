from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.core.drug_db import ANALYTE_PROFILE, PRIMARY_ROUTE_TYPES, STARTER_PRESETS
from app.schemas.simulation import SimulationRequest, SimulationResponse
from app.services.simulation_service import ensure_drug_names, list_drug_payloads, simulate

router = APIRouter(prefix="/api", tags=["simulation"])


@router.get("/drugs")
def get_drugs() -> dict[str, list[dict]]:
    return {"drugs": list_drug_payloads()}


@router.get("/analyte")
def get_analyte() -> dict:
    return {
        "analyte": ANALYTE_PROFILE,
        "primary_routes": PRIMARY_ROUTE_TYPES,
        "starter_presets": STARTER_PRESETS,
    }


@router.post("/simulate", response_model=SimulationResponse)
def simulate_regimen(request: SimulationRequest) -> SimulationResponse:
    if not request.regimens:
        return simulate(request)
    try:
        ensure_drug_names(request.regimens)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return simulate(request)
