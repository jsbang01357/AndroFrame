from __future__ import annotations

from pydantic import Field

from app.schemas.common import BackendModel, UnitType
from app.schemas.profile import PatientProfile
from app.schemas.regimen import Regimen


class SimulationSummary(BackendModel):
    peak: float
    trough: float
    average: float
    fluctuation: float
    max_slope: float


class SimulationRequest(BackendModel):
    profile: PatientProfile
    regimens: list[Regimen]
    days: int = Field(default=90, ge=1, le=365)
    resolution: int = Field(default=24, ge=2, le=240)
    calibration_factors: dict[str, float] | None = None
    stop_day: float | None = None
    resume_day: float | None = None
    unit: UnitType = UnitType.NG_DL


class SimulationResponse(BackendModel):
    t_days: list[float]
    concentration_ng_dl: list[float]
    concentration_nmol_l: list[float] | None = None
    summary: SimulationSummary
    summary_nmol_l: SimulationSummary | None = None
