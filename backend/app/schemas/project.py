from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.schemas.common import BackendModel, UnitType
from app.schemas.lab import LabRecord
from app.schemas.profile import PatientProfile
from app.schemas.regimen import Regimen
from app.schemas.safety import SafetyChecklist
from app.schemas.surgery import SurgeryPlan


class ProjectSettings(BackendModel):
    default_unit: UnitType = UnitType.NG_DL
    default_simulation_days: int = Field(default=90, ge=1, le=365)
    default_resolution: int = Field(default=24, ge=2, le=240)
    language: str = "KO"


class ProjectPayload(BackendModel):
    profile: PatientProfile = Field(default_factory=PatientProfile)
    regimens: list[Regimen] = Field(default_factory=list)
    compare_mode: bool = False
    comparison_regimens: list[Regimen] = Field(default_factory=list)
    labs: list[LabRecord] = Field(default_factory=list)
    calibration_factors: dict[str, float] = Field(default_factory=dict)
    surgery_plan: SurgeryPlan = Field(default_factory=SurgeryPlan)
    settings: ProjectSettings = Field(default_factory=ProjectSettings)
    safety_checklist: SafetyChecklist = Field(default_factory=SafetyChecklist)


class ProjectEnvelope(BackendModel):
    app: str = "AndroFrame"
    version: str = "2.0.0-alpha"
    created_at: datetime | None = None
    updated_at: datetime | None = None
    project: ProjectPayload
