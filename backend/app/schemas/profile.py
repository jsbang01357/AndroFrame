from __future__ import annotations

from datetime import date

from pydantic import Field

from app.schemas.common import BackendModel


class PatientProfile(BackendModel):
    name: str | None = None
    patient_id: str | None = None
    age: int = Field(default=25, ge=15, le=100)
    weight_kg: float = Field(default=60.0, ge=30.0)
    height_cm: float = Field(default=170.0, ge=100.0)
    ast: float | None = Field(default=20.0, ge=0.0)
    alt: float | None = Field(default=20.0, ge=0.0)
    body_fat_percent: float | None = Field(default=22.0, ge=0.0, le=100.0)
    first_hrt_date: date | None = None
