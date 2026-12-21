from __future__ import annotations

from datetime import date

from pydantic import Field

from app.schemas.common import BackendModel, RouteType, UnitType
from app.schemas.profile import PatientProfile
from app.schemas.simulation import SimulationSummary


class SafetyChecklist(BackendModel):
    is_smoker: bool = False
    history_vte: bool = False
    has_migraine: bool = False
    has_uterus_ovaries: bool = False
    recent_bleeding: bool = False
    selected_interactors: list[str] = Field(default_factory=list)


class SafetyRequest(BackendModel):
    profile: PatientProfile = Field(default_factory=PatientProfile)
    checklist: SafetyChecklist = Field(default_factory=SafetyChecklist)
    summary: SimulationSummary
    unit: UnitType = UnitType.NG_DL
    drug_names: list[str] = Field(default_factory=list)
    routes: list[RouteType] = Field(default_factory=list)
    hct: float | None = Field(default=None, ge=0.0, le=1.0)
    hb: float | None = Field(default=None, ge=0.0)
    surgery_type: str | None = None
    anesthesia_is_general: bool = False
    today: date | None = None


class RiskItem(BackendModel):
    level: str
    code: str
    params: dict = Field(default_factory=dict)


class HctThresholds(BackendModel):
    hct_warn: float
    hct_critical: float
    hb_warn: float
    hb_critical: float


class HctEvaluation(BackendModel):
    level: str
    reasons: list[str]
    hct: float | None = None
    hb: float | None = None
    proxy_flag: bool
    measured: bool
    injection_variability: bool
    thresholds: HctThresholds


class RangeStatus(BackendModel):
    type: str
    code: str


class SurgeryRecommendation(BackendModel):
    vte_score: int
    vte_band: str
    stop_days_before: int
    resume_days_after: int
    surgery_risk_level: str | None = None


class SafetyResponse(BackendModel):
    risks: list[RiskItem]
    range_status: RangeStatus | None = None
    bone_risk: bool
    hct_evaluation: HctEvaluation
    monitoring: list[str]
    bmi: float
    surgery: SurgeryRecommendation | None = None
