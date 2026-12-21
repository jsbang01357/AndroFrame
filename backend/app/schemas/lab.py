from __future__ import annotations

from datetime import date as date_type

from pydantic import Field

from app.schemas.common import BackendModel, RouteType


class LabRecord(BackendModel):
    id: str | None = None
    study_id: str | None = None
    day: float | None = None
    date: date_type | None = None
    t_ng_dl: float = Field(ge=0.0)
    route: RouteType | None = None
    note: str | None = None
