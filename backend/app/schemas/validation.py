from __future__ import annotations

from datetime import date

from pydantic import Field

from app.schemas.common import BackendModel, RouteType
from app.schemas.profile import PatientProfile


class ValidationInputRow(BackendModel):
    study_id: str
    profile: PatientProfile | None = None
    drug_name: str
    route: RouteType | None = None
    dose_mg: float = Field(ge=0.0)
    interval_days: float = Field(gt=0.0)
    last_dose_date: date | None = None
    stop_date: date | None = None
    lab_date: date | None = None
    days_since_last_dose: float | None = None
    observed_t_ng_dl: float = Field(ge=0.0)


class ValidationResultRow(BackendModel):
    study_id: str
    observed_t_ng_dl: float
    predicted_t_ng_dl: float
    error: float
    absolute_error: float
    days_since_last_dose: float
    drug_name: str
    dose_mg: float
    interval_days: float
    route: RouteType | None = None


class ValidationMetrics(BackendModel):
    n: int
    mae: float
    rmse: float
    bias: float
    median_absolute_error: float


class ValidationRequest(BackendModel):
    rows: list[ValidationInputRow]


class ValidationResponse(BackendModel):
    rows: list[ValidationResultRow]
    metrics: ValidationMetrics
