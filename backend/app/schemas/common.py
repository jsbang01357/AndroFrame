from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, ConfigDict


class RouteType(str, Enum):
    INJECTION = "Injection"
    ORAL = "Oral"
    TRANSDERMAL = "Transdermal"
    SUBLINGUAL = "Sublingual"
    ANTI_ANDROGEN = "Anti-Androgen"
    PROGESTERONE = "Progesterone"
    GNRH_AGONIST = "GnRH-Agonist"


class DrugRiskLevel(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class UnitType(str, Enum):
    NG_DL = "ng/dL"
    NMOL_L = "nmol/L"


class APIError(BaseModel):
    code: str
    message: str
    detail: dict | None = None


class BackendModel(BaseModel):
    model_config = ConfigDict(use_enum_values=True, populate_by_name=True)
