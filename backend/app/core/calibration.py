from __future__ import annotations

import numpy as np

from app.core.drug_db import DRUG_DB
from app.core.pk import HormoneAnalyzer


def calculate_calibration_factor(
    analyzer: HormoneAnalyzer,
    schedule_list: list[dict],
    lab_day: float,
    lab_value: float,
    target_route: str = "Injection",
    current_factors: dict[str, float] | None = None,
) -> float:
    if lab_value <= 0:
        return 1.0

    current_factors = current_factors or {}
    calc_factors = dict(current_factors)
    calc_factors[target_route] = 1.0

    other_schedule = [d for d in schedule_list if d["name"] in DRUG_DB and DRUG_DB[d["name"]].type != target_route]
    target_schedule = [d for d in schedule_list if d["name"] in DRUG_DB and DRUG_DB[d["name"]].type == target_route]

    t_sim, c_other = analyzer.simulate_schedule(other_schedule, days=int(lab_day) + 1, resolution=24, calibration_factors=calc_factors)
    _, c_target = analyzer.simulate_schedule(target_schedule, days=int(lab_day) + 1, resolution=24, calibration_factors={target_route: 1.0})

    window_mask = (t_sim >= max(0, lab_day - 0.5)) & (t_sim <= lab_day + 0.1)
    if np.any(window_mask):
        c_total = c_other + c_target
        trough_rel_idx = int(np.argmin(c_total[window_mask]))
        actual_idx = np.where(window_mask)[0][trough_rel_idx]
        conc_other = c_other[actual_idx]
        conc_target = c_target[actual_idx]
    else:
        idx = int(np.abs(t_sim - lab_day).argmin())
        conc_other = c_other[idx]
        conc_target = c_target[idx]

    if conc_target < 0.1:
        return 1.0

    return float(np.clip((lab_value - conc_other) / conc_target, 0.1, 5.0))


def calculate_weighted_calibration_factor(
    analyzer: HormoneAnalyzer,
    schedule_list: list[dict],
    lab_history: list[dict],
    target_route: str = "Injection",
    current_factors: dict[str, float] | None = None,
) -> float:
    if not lab_history:
        return 1.0

    factors: list[float] = []
    weights: list[float] = []
    for record in lab_history:
        factor = calculate_calibration_factor(
            analyzer,
            schedule_list=schedule_list,
            lab_day=float(record["day"]),
            lab_value=float(record["value"]),
            target_route=target_route,
            current_factors=current_factors,
        )
        factors.append(factor)
        weights.append(float(np.exp(float(record["day"]) / 14.0)))

    return float(np.average(factors, weights=weights)) if factors else 1.0
