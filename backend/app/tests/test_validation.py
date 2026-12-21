from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_validation_one_row() -> None:
    response = client.post(
        "/api/validate",
        json={
            "rows": [
                {
                    "study_id": "case-1",
                    "drug_name": "Testosterone Enanthate (IM)",
                    "route": "Injection",
                    "dose_mg": 100,
                    "interval_days": 14,
                    "days_since_last_dose": 7,
                    "observed_t_ng_dl": 550,
                }
            ]
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["metrics"]["n"] == 1
    assert len(payload["rows"]) == 1


def test_validation_multi_row_metrics() -> None:
    response = client.post(
        "/api/validate",
        json={
            "rows": [
                {
                    "study_id": "case-1",
                    "drug_name": "Testosterone Enanthate (IM)",
                    "route": "Injection",
                    "dose_mg": 100,
                    "interval_days": 14,
                    "days_since_last_dose": 7,
                    "observed_t_ng_dl": 550,
                },
                {
                    "study_id": "case-2",
                    "drug_name": "Testosterone Gel 1%",
                    "route": "Transdermal",
                    "dose_mg": 50,
                    "interval_days": 1,
                    "days_since_last_dose": 1,
                    "observed_t_ng_dl": 480,
                },
            ]
        },
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["metrics"]["n"] == 2
    assert payload["metrics"]["mae"] >= 0
    assert payload["metrics"]["rmse"] >= 0
