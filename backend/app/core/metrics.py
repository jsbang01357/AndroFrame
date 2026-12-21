"""Concentration metrics.

`summary` reproduces the legacy `calculate_stats` behaviour: trough and average
are taken over the maintenance (steady-state) span only, so the initial rise
from zero — and any post-cessation decay — does not drag the trough to 0.
"""

from __future__ import annotations

from statistics import median

import numpy as np

STEADY_STATE_PEAK_RATIO = 0.99


def peak(values: list[float] | np.ndarray) -> float:
    return float(np.max(values)) if len(values) else 0.0


def trough(values: list[float] | np.ndarray) -> float:
    return float(np.min(values)) if len(values) else 0.0


def average(values: list[float] | np.ndarray) -> float:
    return float(np.mean(values)) if len(values) else 0.0


def max_slope(values: list[float] | np.ndarray, t_days: list[float] | np.ndarray) -> float:
    if len(values) <= 1 or len(t_days) <= 1:
        return 0.0
    dy = np.diff(values)
    dt = np.diff(t_days)
    safe_dt = np.where(dt == 0, np.nan, dt)
    return float(np.nanmax(np.abs(dy / safe_dt)))


def steady_state_slice(values: list[float] | np.ndarray) -> np.ndarray:
    """Values between the first and last near-peak sample.

    With a single peak, everything after it counts, so a decaying tail is kept
    but the initial ramp is not.
    """
    array = np.asarray(values, dtype=float)
    if array.size == 0:
        return array

    peak_value = float(np.max(array))
    if peak_value <= 0:
        return array

    threshold = peak_value * STEADY_STATE_PEAK_RATIO
    near_peak = np.flatnonzero(array >= threshold)
    if near_peak.size == 0:
        return array

    first_idx = int(near_peak[0])
    last_idx = int(near_peak[-1])
    if first_idx == last_idx:
        return array[first_idx:]
    return array[first_idx : last_idx + 1]


def fluctuation(values: list[float] | np.ndarray) -> float:
    """Peak-to-trough swing as a percentage of the maintenance average."""
    maintenance = steady_state_slice(values)
    avg = average(maintenance)
    if avg <= 0:
        return 0.0
    return float(((peak(values) - trough(maintenance)) / avg) * 100.0)


def summary(values: list[float] | np.ndarray, t_days: list[float] | np.ndarray) -> dict[str, float]:
    array = np.asarray(values, dtype=float)
    if array.size == 0 or float(np.max(array)) <= 0:
        return {"peak": 0.0, "trough": 0.0, "average": 0.0, "fluctuation": 0.0, "max_slope": 0.0}

    maintenance = steady_state_slice(array)
    peak_value = peak(array)
    trough_value = trough(maintenance)
    avg_value = average(maintenance)
    return {
        "peak": peak_value,
        "trough": trough_value,
        "average": avg_value,
        "fluctuation": float(((peak_value - trough_value) / avg_value) * 100.0) if avg_value > 0 else 0.0,
        "max_slope": max_slope(array, t_days),
    }


def window_summary(
    values: list[float] | np.ndarray,
    t_days: list[float] | np.ndarray,
    start_day: float,
    end_day: float | None = None,
) -> dict[str, float]:
    """Summary restricted to a time window, for steady-state reporting."""
    t_array = np.asarray(t_days, dtype=float)
    v_array = np.asarray(values, dtype=float)
    mask = t_array >= start_day
    if end_day is not None:
        mask &= t_array <= end_day
    if not np.any(mask):
        return summary(v_array, t_array)
    return summary(v_array[mask], t_array[mask])


def rmse(observed: list[float], predicted: list[float]) -> float:
    if not observed:
        return 0.0
    diffs = np.array(predicted) - np.array(observed)
    return float(np.sqrt(np.mean(np.square(diffs))))


def mae(observed: list[float], predicted: list[float]) -> float:
    if not observed:
        return 0.0
    return float(np.mean(np.abs(np.array(predicted) - np.array(observed))))


def bias(observed: list[float], predicted: list[float]) -> float:
    if not observed:
        return 0.0
    return float(np.mean(np.array(predicted) - np.array(observed)))


def median_absolute_error(observed: list[float], predicted: list[float]) -> float:
    if not observed:
        return 0.0
    absolute_errors = np.abs(np.array(predicted) - np.array(observed))
    return float(median(absolute_errors.tolist()))
