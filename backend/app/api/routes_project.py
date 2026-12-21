from __future__ import annotations

from fastapi import APIRouter

from app.schemas.project import ProjectEnvelope
from app.services.project_service import normalize_project

router = APIRouter(prefix="/api/project", tags=["project"])


@router.post("/validate", response_model=ProjectEnvelope)
def validate_project(payload: ProjectEnvelope) -> ProjectEnvelope:
    return normalize_project(payload)
