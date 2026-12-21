from __future__ import annotations

from pydantic import Field

from app.schemas.common import BackendModel, RouteType


class Regimen(BackendModel):
    id: str | None = None
    drug_name: str
    route: RouteType | None = None
    dose_mg: float = Field(ge=0.0)
    interval_days: float = Field(gt=0.0)
    offset_days: float = 0.0
    duration_days: float = Field(default=1.0, gt=0.0)
    is_cycling: bool = False
