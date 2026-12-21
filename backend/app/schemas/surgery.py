from __future__ import annotations

from datetime import date

from app.schemas.common import BackendModel


class SurgeryPlan(BackendModel):
    enabled: bool = False
    selected_surgery_type: str | None = None
    anesthesia_type: str | None = None
    auto_recommend: bool | None = None
    stop_day: float | None = None
    resume_day: float | None = None
    surgery_day: float | None = None
    stop_date: date | None = None
    resume_date: date | None = None
    surgery_date: date | None = None
    graph_days: int | None = None
    safe_threshold_ng_dl: float | None = None
