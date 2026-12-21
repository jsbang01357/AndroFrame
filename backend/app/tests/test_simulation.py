from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _profile() -> dict:
    return {
        "age": 28,
        "weight_kg": 70,
        "height_cm": 172,
        "ast": 20,
        "alt": 20,
        "body_fat_percent": 22,
    }


def _simulate(regimens: list[dict], **kwargs) -> dict:
    body = {"profile": _profile(), "regimens": regimens, "days": 60, "resolution": 24}
    body.update(kwargs)
    response = client.post("/api/simulate", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def test_weekly_enanthate_reaches_transmasculine_range() -> None:
    payload = _simulate(
        [
            {
                "drug_name": "Testosterone Enanthate (IM)",
                "route": "Injection",
                "dose_mg": 100,
                "interval_days": 7,
            }
        ]
    )
    summary = payload["summary"]
    assert len(payload["t_days"]) == 1440
    # 100 mg weekly should land in a plausible male-range average, not a female one.
    assert 300 < summary["average"] < 1200
    assert summary["trough"] > 0
    assert summary["peak"] >= summary["trough"]


def test_daily_gel_is_steadier_than_weekly_injection() -> None:
    gel = _simulate(
        [{"drug_name": "Testosterone Gel 1%", "route": "Transdermal", "dose_mg": 50, "interval_days": 1}]
    )
    injection = _simulate(
        [{"drug_name": "Testosterone Enanthate (IM)", "route": "Injection", "dose_mg": 100, "interval_days": 7}]
    )
    assert gel["summary"]["fluctuation"] < injection["summary"]["fluctuation"]


def test_depot_undecanoate_uses_two_compartment_model() -> None:
    payload = _simulate(
        [
            {
                "drug_name": "Testosterone Undecanoate (Long-acting IM)",
                "route": "Injection",
                "dose_mg": 1000,
                "interval_days": 84,
            }
        ],
        days=240,
    )
    concentrations = payload["concentration_ng_dl"]
    assert max(concentrations) > 100
    # The depot model rises gradually rather than spiking within the first day.
    first_day = concentrations[: 24]
    assert max(first_day) < max(concentrations) * 0.5


def test_simulation_empty_regimen() -> None:
    payload = _simulate([], days=10)
    assert max(payload["concentration_ng_dl"]) == 0
    assert payload["summary"]["peak"] == 0


def test_stop_and_resume_creates_a_gap() -> None:
    payload = _simulate(
        [{"drug_name": "Testosterone Enanthate (IM)", "route": "Injection", "dose_mg": 100, "interval_days": 7}],
        days=60,
        stop_day=14,
        resume_day=35,
    )
    t_days = payload["t_days"]
    values = payload["concentration_ng_dl"]
    during_gap = [v for t, v in zip(t_days, values) if 30 <= t <= 34]
    before_gap = [v for t, v in zip(t_days, values) if 10 <= t <= 14]
    assert max(during_gap) < max(before_gap)


def test_nmol_unit_conversion() -> None:
    payload = _simulate(
        [{"drug_name": "Testosterone Enanthate (IM)", "route": "Injection", "dose_mg": 100, "interval_days": 7}],
        unit="nmol/L",
    )
    assert payload["concentration_nmol_l"] is not None
    assert payload["summary_nmol_l"] is not None
    assert payload["summary_nmol_l"]["peak"] < payload["summary"]["peak"]


def test_unknown_drug_returns_400() -> None:
    response = client.post(
        "/api/simulate",
        json={
            "profile": _profile(),
            "regimens": [{"drug_name": "Estradiol Valerate", "route": "Injection", "dose_mg": 1, "interval_days": 1}],
        },
    )
    assert response.status_code == 400


def test_analyte_endpoint_describes_testosterone() -> None:
    payload = client.get("/api/analyte").json()
    assert payload["analyte"]["short_label"] == "T"
    assert payload["primary_routes"] == ["Injection", "Transdermal", "Oral"]
    assert len(payload["starter_presets"]) >= 2
