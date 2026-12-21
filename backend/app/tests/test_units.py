import pytest

from app.core.units import (
    NMOL_PER_NG_DL,
    convert_ng_dl_to_nmol,
    convert_nmol_to_ng_dl,
    convert_series_ng_dl_to_nmol,
)


def test_known_clinical_conversion() -> None:
    # 600 ng/dL is a typical mid-range transmasculine level (~20.8 nmol/L)
    assert convert_ng_dl_to_nmol(600) == pytest.approx(20.82, abs=0.01)


def test_round_trip() -> None:
    assert convert_nmol_to_ng_dl(convert_ng_dl_to_nmol(450)) == pytest.approx(450)


def test_series_conversion() -> None:
    assert convert_series_ng_dl_to_nmol([0, 100]) == pytest.approx([0, 100 * NMOL_PER_NG_DL])
