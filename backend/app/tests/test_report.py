from io import BytesIO

from fastapi.testclient import TestClient
from pypdf import PdfReader

from app.main import app

client = TestClient(app)


def _project() -> dict:
    return {
        "profile": {
            "name": "사용자",
            "patient_id": "0000",
            "age": 25,
            "weight_kg": 60,
            "height_cm": 170,
            "ast": 20,
            "alt": 20,
            "body_fat_percent": 22,
        },
        "regimens": [
            {
                "drug_name": "Testosterone Enanthate (IM)",
                "route": "Injection",
                "dose_mg": 100,
                "interval_days": 7,
                "offset_days": 0,
                "duration_days": 1,
                "is_cycling": False,
            }
        ],
        "compare_mode": False,
        "comparison_regimens": [],
        "labs": [],
        "calibration_factors": {"Injection": 1.0},
        "surgery_plan": {
            "enabled": True,
            "selected_surgery_type": "흉부 남성화 수술 (Top Surgery)",
            "anesthesia_type": "general",
            "stop_day": 30,
            "surgery_day": 44,
            "resume_day": 50,
            "safe_threshold_ng_dl": 700,
        },
        "settings": {
            "default_unit": "ng/dL",
            "default_simulation_days": 90,
            "default_resolution": 24,
            "language": "KO",
        },
        "safety_checklist": {
            "is_smoker": False,
            "history_vte": False,
            "has_migraine": False,
            "has_uterus_ovaries": True,
            "recent_bleeding": False,
            "selected_interactors": [],
        },
    }


def _simulation() -> dict:
    return {
        "t_days": [0, 1, 2, 3, 4],
        "concentration_ng_dl": [0, 250, 700, 550, 350],
        "summary": {
            "peak": 700,
            "trough": 350,
            "average": 520,
            "fluctuation": 67,
            "max_slope": 250,
        },
    }


def test_pdf_report_endpoint_returns_renderable_pdf() -> None:
    response = client.post(
        "/api/report/pdf",
        json={
            "project": _project(),
            "latest_simulation": _simulation(),
            "latest_comparison_simulation": None,
            "latest_validation": None,
        },
    )

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.content.startswith(b"%PDF")

    reader = PdfReader(BytesIO(response.content))
    assert len(reader.pages) >= 1
    text = "\n".join(page.extract_text() or "" for page in reader.pages)
    assert "AndroFrame" in text
    assert "Scenario A" in text
