from datetime import date

from fastapi.testclient import TestClient

from app.core.safety import (
    calculate_vte_risk_score,
    check_slope_risk,
    evaluate_hct_hb_risk,
    recommend_surgery_timing_days,
)
from app.main import app

client = TestClient(app)


def _request(**overrides) -> dict:
    body = {
        "profile": {"age": 30, "weight_kg": 70, "height_cm": 172, "ast": 20, "alt": 20},
        "checklist": {},
        "summary": {"peak": 650, "trough": 420, "average": 520, "fluctuation": 44, "max_slope": 60},
        "unit": "ng/dL",
        "drug_names": ["Testosterone Enanthate (IM)"],
        "routes": ["Injection"],
    }
    body.update(overrides)
    response = client.post("/api/safety", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def test_in_range_regimen_is_clean() -> None:
    payload = _request()
    codes = {risk["code"] for risk in payload["risks"]}
    assert "risk_t_peak_high" not in codes
    assert "risk_t_polycythemia" not in codes
    assert payload["range_status"]["code"] == "monotherapy_t_in_range"
    assert payload["bone_risk"] is False


def test_high_peak_and_average_flag_erythrocytosis() -> None:
    payload = _request(
        summary={"peak": 1400, "trough": 500, "average": 900, "fluctuation": 60, "max_slope": 120}
    )
    risks = {risk["code"]: risk["level"] for risk in payload["risks"]}
    assert risks["risk_t_peak_high"] == "CRITICAL"
    assert risks["risk_t_polycythemia"] == "CRITICAL"


def test_low_trough_flags_mood_and_bone_risk() -> None:
    payload = _request(
        summary={"peak": 400, "trough": 120, "average": 260, "fluctuation": 110, "max_slope": 40}
    )
    codes = {risk["code"] for risk in payload["risks"]}
    assert "risk_mood_swing" in codes
    assert payload["bone_risk"] is True
    assert payload["range_status"]["code"] == "monotherapy_t_low"


def test_measured_hct_overrides_proxy() -> None:
    payload = _request(hct=0.56)
    risks = {risk["code"]: risk["level"] for risk in payload["risks"]}
    assert risks["risk_hct_direct_critical"] == "CRITICAL"
    assert payload["hct_evaluation"]["measured"] is True


def test_nmol_input_is_converted_before_thresholds() -> None:
    # 1400 ng/dL expressed in nmol/L must trip the same critical peak rule.
    payload = _request(
        unit="nmol/L",
        summary={"peak": 48.6, "trough": 17.4, "average": 31.2, "fluctuation": 60, "max_slope": 4.2},
    )
    risks = {risk["code"] for risk in payload["risks"]}
    assert "risk_t_peak_high" in risks


def test_reproductive_guidance_requires_opt_in() -> None:
    baseline = {risk["code"] for risk in _request()["risks"]}
    assert "risk_repro_not_contraception" not in baseline

    payload = _request(
        checklist={"has_uterus_ovaries": True, "recent_bleeding": True},
        profile={"age": 30, "weight_kg": 70, "height_cm": 172, "first_hrt_date": "2025-01-01"},
        today="2026-01-01",
    )
    codes = {risk["code"] for risk in payload["risks"]}
    assert "risk_repro_not_contraception" in codes
    assert "risk_repro_bleeding_persist" in codes


def test_liver_and_interaction_warnings() -> None:
    payload = _request(
        profile={"age": 30, "weight_kg": 70, "height_cm": 172, "ast": 85, "alt": 70},
        drug_names=["Oral Testosterone Undecanoate"],
        routes=["Oral"],
        checklist={"selected_interactors": ["Ketoconazole (항진균제)"]},
    )
    codes = {risk["code"] for risk in payload["risks"]}
    assert "liver_risk" in codes
    assert "interaction_cyp3a4_inhibitor" in codes


def test_interactions_need_a_cyp3a4_substrate() -> None:
    payload = _request(checklist={"selected_interactors": ["Ketoconazole (항진균제)"]})
    codes = {risk["code"] for risk in payload["risks"]}
    assert "interaction_cyp3a4_inhibitor" not in codes


def test_surgery_recommendation_scales_with_risk() -> None:
    low = _request(surgery_type="흉부 남성화 수술 (Top Surgery)")["surgery"]
    high = _request(
        surgery_type="메타이디오플라스티/팔로플라스티",
        anesthesia_is_general=True,
        checklist={"is_smoker": True, "history_vte": True},
        profile={"age": 52, "weight_kg": 95, "height_cm": 170},
    )["surgery"]
    assert high["vte_score"] > low["vte_score"]
    assert high["stop_days_before"] >= low["stop_days_before"]
    assert high["vte_band"] in {"HIGH", "VERY_HIGH"}


def test_safety_reference_endpoint() -> None:
    payload = client.get("/api/safety/reference").json()
    assert len(payload["surgery_types"]) == 4
    assert "Grapefruit (자몽)" in payload["interactions"]


def test_slope_rule_uses_absolute_and_relative_limits() -> None:
    assert check_slope_risk(400, 900) is True       # absolute
    assert check_slope_risk(60, 100) is True        # relative (60%)
    assert check_slope_risk(60, 600) is False


def test_vte_score_components() -> None:
    base, _ = calculate_vte_risk_score(
        age=30, weight_kg=70, height_cm=175, is_smoker=False, history_vte=False,
        surgery_risk_level="MEDIUM", has_oral_primary=False,
    )
    worse, band = calculate_vte_risk_score(
        age=62, weight_kg=100, height_cm=170, is_smoker=True, history_vte=True,
        surgery_risk_level="HIGH", has_oral_primary=True, avg_level=900, peak_level=1100,
    )
    assert worse > base
    assert band == "VERY_HIGH"


def test_hct_proxy_only_when_unmeasured() -> None:
    proxy = evaluate_hct_hb_risk(avg_level=900)
    assert proxy["level"] == "CRITICAL" and proxy["proxy_flag"] is True
    normal = evaluate_hct_hb_risk(hct=0.44, avg_level=500)
    assert normal["level"] == "NORMAL"


def test_surgery_timing_is_conservative_for_high_risk() -> None:
    stop, resume = recommend_surgery_timing_days(
        vte_score=8, surgery_risk_level="HIGH", anesthesia_is_general=True,
        has_oral_primary=True, high_hct_risk=True,
    )
    assert stop >= 7 and resume >= 10
