"""Testosterone unit conversion.

Base unit is ng/dL. The alternate clinical unit is nmol/L.
Conversion factor: 1 ng/dL = 0.0347 nmol/L (MW 288.42 g/mol).
"""

from __future__ import annotations

NMOL_PER_NG_DL = 0.0347


def convert_ng_dl_to_nmol(value: float) -> float:
    return value * NMOL_PER_NG_DL


def convert_nmol_to_ng_dl(value: float) -> float:
    return value / NMOL_PER_NG_DL


def convert_series_ng_dl_to_nmol(values: list[float]) -> list[float]:
    return [convert_ng_dl_to_nmol(value) for value in values]
