from __future__ import annotations

from app.schemas.common import BackendModel
from app.schemas.project import ProjectPayload
from app.schemas.simulation import SimulationResponse
from app.schemas.validation import ValidationResponse


class ReportPdfRequest(BackendModel):
    project: ProjectPayload
    latest_simulation: SimulationResponse | None = None
    latest_comparison_simulation: SimulationResponse | None = None
    latest_validation: ValidationResponse | None = None
