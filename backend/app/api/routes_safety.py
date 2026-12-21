from __future__ import annotations

from fastapi import APIRouter

from app.core.drug_db import GUIDELINES, SURGERY_TYPES, get_interaction_list
from app.schemas.safety import SafetyRequest, SafetyResponse
from app.services.safety_service import analyze

router = APIRouter(prefix="/api", tags=["safety"])


@router.post("/safety", response_model=SafetyResponse)
def analyze_safety(request: SafetyRequest) -> SafetyResponse:
    return analyze(request)


@router.get("/safety/reference")
def get_safety_reference() -> dict:
    return {
        "guidelines": GUIDELINES,
        "surgery_types": [
            {
                "name": name,
                "risk": payload["risk"],
                "cessation_weeks": payload.get("cessation_weeks"),
                "min_hrt_months": payload.get("min_hrt_months"),
                "desc": payload.get("desc"),
                "desc_en": payload.get("desc_en"),
            }
            for name, payload in SURGERY_TYPES.items()
        ],
        "interactions": get_interaction_list(),
    }
