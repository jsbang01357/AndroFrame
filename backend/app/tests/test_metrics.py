import numpy as np
import pytest

from app.core.metrics import steady_state_slice, summary


def test_summary_ignores_initial_rise() -> None:
    # Ramp from zero then oscillate: trough must come from the maintenance span,
    # not from the zero at t=0.
    values = [0.0, 100.0, 400.0, 700.0, 500.0, 690.0, 450.0, 700.0]
    t_days = list(range(len(values)))
    result = summary(values, t_days)
    assert result["peak"] == 700.0
    assert result["trough"] == 450.0
    assert result["average"] > 450.0


def test_summary_empty_and_zero() -> None:
    assert summary([], [])["peak"] == 0.0
    assert summary([0.0, 0.0], [0, 1])["average"] == 0.0


def test_steady_state_slice_single_peak_keeps_tail() -> None:
    values = np.array([0.0, 50.0, 100.0, 40.0, 10.0])
    assert steady_state_slice(values).tolist() == pytest.approx([100.0, 40.0, 10.0])


def test_fluctuation_is_relative_to_maintenance_average() -> None:
    result = summary([0.0, 600.0, 400.0, 598.0, 420.0], [0, 1, 2, 3, 4])
    assert result["fluctuation"] > 0
    assert result["max_slope"] == pytest.approx(600.0)
