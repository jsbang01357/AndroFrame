from __future__ import annotations

from fastapi import APIRouter

from app.schemas.validation import ValidationRequest, ValidationResponse
from app.services.validation_service import validate_rows

router = APIRouter(prefix="/api", tags=["validation"])


@router.post("/validate", response_model=ValidationResponse)
def validate_batch(request: ValidationRequest) -> ValidationResponse:
    return validate_rows(request.rows)
