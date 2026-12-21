import unittest
from unittest.mock import patch

import numpy as np

import analysis
import data
import utils


class TransmascRegressionTests(unittest.TestCase):
    def setUp(self):
        self.profile = {"age": 35, "weight": 70.0, "height": 175.0, "ast": 20.0, "alt": 20.0}

    def test_vte_score_increases_with_high_t_exposure(self):
        low_score, _, _ = utils.calculate_vte_risk_score(
            self.profile, is_smoker=False, history_vte=False, surgery_risk_level="MEDIUM",
            has_oral_primary=False, avg_level=450.0, peak_level=700.0
        )
        high_score, _, _ = utils.calculate_vte_risk_score(
            self.profile, is_smoker=False, history_vte=False, surgery_risk_level="MEDIUM",
            has_oral_primary=False, avg_level=850.0, peak_level=1200.0
        )
        self.assertGreater(high_score, low_score)

    def test_transmasc_surgery_timing_rule_is_more_conservative_for_high_risk(self):
        stop_low, resume_low = utils.recommend_surgery_timing_days(
            vte_score=3, surgery_risk_level="MEDIUM", anesthesia_is_general=False,
            has_oral_primary=False, high_hct_risk=False
        )
        stop_high, resume_high = utils.recommend_surgery_timing_days(
            vte_score=8, surgery_risk_level="HIGH", anesthesia_is_general=True,
            has_oral_primary=True, high_hct_risk=True
        )
        self.assertGreaterEqual(stop_high, stop_low)
        self.assertGreaterEqual(resume_high, resume_low)
        self.assertGreaterEqual(stop_high, 7)
        self.assertGreaterEqual(resume_high, 10)

    def test_safety_analysis_flags_polycythemia_risk(self):
        with patch("utils.t", side_effect=lambda key: key):
            res = utils.perform_safety_analysis(
                drugs=[{"name": "Testosterone Enanthate (IM)", "type": "Injection"}],
                user_profile=self.profile,
                is_smoker=False,
                history_vte=False,
                has_migraine=False,
                stats={"peak": 1200.0, "trough": 280.0, "avg": 900.0, "max_slope": 50.0},
                stats_b=None,
                unit_choice=data.get_primary_axis_profile()["base_unit"],
                compare_mode=False,
                checklist={},
                interactors=[],
            )
        messages = [r.get("msg", "") for r in res.get("risks", [])]
        self.assertTrue(any("risk_t_polycythemia" in m for m in messages))

    def test_nebido_path_smoke(self):
        an = analysis.HormoneAnalyzer(user_weight=70.0, user_age=30, user_height=175.0)
        sched = [{
            "name": "Testosterone Undecanoate (Long-acting IM)",
            "type": "Injection",
            "dose": 1000.0,
            "interval": 84.0,
            "id": "tu1"
        }]
        t_days, y = an.simulate_schedule(sched, days=180, resolution=24)
        self.assertEqual(len(t_days), len(y))
        self.assertTrue(np.isfinite(y).all())
        self.assertGreater(float(np.max(y)), 0.0)

    def test_nebido_param_resolution_and_override(self):
        params = data.get_nebido_2c_params(
            drug_name="Testosterone Undecanoate (Long-acting IM)",
            profile={"weight": 84.0, "body_fat": 30.0},
            overrides={"dose_scale": 0.12}
        )
        self.assertIn("ka", params)
        self.assertIn("vc_scale", params)
        self.assertAlmostEqual(float(params["dose_scale"]), 0.12, places=6)

        an = analysis.HormoneAnalyzer(user_weight=70.0, user_age=30, user_height=175.0)
        sched_base = [{
            "name": "Testosterone Undecanoate (Long-acting IM)",
            "type": "Injection",
            "dose": 1000.0,
            "interval": 84.0,
            "id": "tu_base"
        }]
        sched_tuned = [{
            "name": "Testosterone Undecanoate (Long-acting IM)",
            "type": "Injection",
            "dose": 1000.0,
            "interval": 84.0,
            "id": "tu_tuned",
            "nebido_2c_params": {"dose_scale": 0.14}
        }]
        _, y_base = an.simulate_schedule(sched_base, days=120, resolution=24)
        _, y_tuned = an.simulate_schedule(sched_tuned, days=120, resolution=24)
        self.assertGreater(float(np.max(y_tuned)), float(np.max(y_base)))

    def test_surgery_timing_matrix_by_anesthesia_risk_and_hct_proxy(self):
        analyte = data.get_primary_axis_profile()
        stop_moderate = int(analyte.get("surgery_stop_moderate_days", 3))
        stop_high = int(analyte.get("surgery_stop_high_days", 7))
        resume_default = int(analyte.get("surgery_resume_default_days", 3))
        resume_general = int(analyte.get("surgery_resume_general_days", 5))
        resume_high = int(analyte.get("surgery_resume_high_days", 7))
        resume_very_high = int(analyte.get("surgery_resume_very_high_days", 10))

        # Low-risk baseline
        stop, resume = utils.recommend_surgery_timing_days(
            vte_score=3, surgery_risk_level="LOW", anesthesia_is_general=False,
            has_oral_primary=False, high_hct_risk=False
        )
        self.assertEqual((stop, resume), (0, resume_default))

        # General anesthesia only
        stop, resume = utils.recommend_surgery_timing_days(
            vte_score=3, surgery_risk_level="LOW", anesthesia_is_general=True,
            has_oral_primary=False, high_hct_risk=False
        )
        self.assertEqual((stop, resume), (stop_moderate, resume_general))

        # High surgery risk only
        stop, resume = utils.recommend_surgery_timing_days(
            vte_score=3, surgery_risk_level="HIGH", anesthesia_is_general=False,
            has_oral_primary=False, high_hct_risk=False
        )
        self.assertEqual((stop, resume), (stop_high, resume_high))

        # Hct proxy high only
        stop, resume = utils.recommend_surgery_timing_days(
            vte_score=3, surgery_risk_level="MEDIUM", anesthesia_is_general=False,
            has_oral_primary=False, high_hct_risk=True
        )
        self.assertEqual((stop, resume), (stop_high, resume_very_high))

        # Oral + mid VTE floor rule
        stop, resume = utils.recommend_surgery_timing_days(
            vte_score=4, surgery_risk_level="LOW", anesthesia_is_general=False,
            has_oral_primary=True, high_hct_risk=False
        )
        self.assertEqual(stop, 5)
        self.assertEqual(resume, resume_default)

        # Combined very high context should keep most conservative resume
        stop, resume = utils.recommend_surgery_timing_days(
            vte_score=8, surgery_risk_level="HIGH", anesthesia_is_general=True,
            has_oral_primary=True, high_hct_risk=True
        )
        self.assertEqual(stop, stop_high)
        self.assertEqual(resume, resume_very_high)

    def test_hct_proxy_threshold_boundary_for_main_flow(self):
        hct_risk_avg = float(data.get_primary_axis_profile().get("hct_risk_avg", 700.0))
        self.assertFalse(utils.is_high_hct_proxy(None))
        self.assertFalse(utils.is_high_hct_proxy(hct_risk_avg - 0.1))
        self.assertTrue(utils.is_high_hct_proxy(hct_risk_avg))
        self.assertTrue(utils.is_high_hct_proxy(hct_risk_avg + 50.0))

    def test_auto_calibration_loop_reduces_rmse(self):
        an = analysis.HormoneAnalyzer(user_weight=70.0, user_age=30, user_height=175.0)
        sched = [{
            "name": "Testosterone Gel 1%",
            "type": "Transdermal",
            "dose": 50.0,
            "interval": 1.0,
            "id": "gel1"
        }]

        # Synthetic "real" lab signal generated from hidden true factor.
        true_factor = 1.35
        t_true, y_true = an.simulate_schedule(
            sched, days=42, resolution=24,
            calibration_factors={"Transdermal": true_factor}
        )
        sample_days = [14.0, 21.0, 28.0, 35.0]
        labs = []
        for d in sample_days:
            idx = (np.abs(t_true - d)).argmin()
            labs.append({"day": float(d), "value": float(y_true[idx])})

        result = an.auto_calibrate_from_lab_data(
            sched,
            lab_history_by_route={"Transdermal": labs},
            initial_factors={"Transdermal": 1.0},
            max_iters=5,
            tolerance=1e-4,
            resolution=24,
            sim_days=42,
        )
        self.assertIsNotNone(result.get("rmse_before"))
        self.assertIsNotNone(result.get("rmse_after"))
        self.assertLess(float(result["rmse_after"]), float(result["rmse_before"]))
        self.assertAlmostEqual(float(result["factors"]["Transdermal"]), true_factor, delta=0.25)

    def test_calibration_error_report_builder(self):
        report = utils.build_calibration_error_report({
            "iterations": 3,
            "converged": True,
            "rmse_before": 120.0,
            "rmse_after": 80.0,
            "rmse_improvement": 40.0,
            "rmse_improvement_pct": 33.333,
            "per_route": {
                "Injection": {"old_factor": 1.0, "new_factor": 1.2, "delta": 0.2, "labs": 2}
            }
        }, unit_choice=data.get_primary_axis_profile()["base_unit"])
        self.assertTrue(report["summary"]["valid"])
        self.assertIn("Calibration Error Report", report["markdown"])
        self.assertEqual(len(report["per_route"]), 1)

    def test_hct_hb_direct_threshold_eval(self):
        stats = {"avg": 650.0, "peak": 900.0, "trough": 350.0, "fluctuation": 25.0, "max_slope": 80.0}
        e = utils.evaluate_hct_hb_risk(
            {"hct": 0.55, "hb": 17.0},
            stats=stats,
            unit_choice=data.get_primary_axis_profile()["base_unit"],
            drugs=[{"type": "Injection"}],
        )
        self.assertEqual(e["level"], "CRITICAL")

    def test_hct_hb_injection_variability_hint_flag(self):
        stats = {"avg": 720.0, "peak": 1100.0, "trough": 250.0, "fluctuation": 55.0, "max_slope": 180.0}
        e = utils.evaluate_hct_hb_risk(
            {"hct": None, "hb": None},
            stats=stats,
            unit_choice=data.get_primary_axis_profile()["base_unit"],
            drugs=[{"type": "Injection"}],
        )
        self.assertTrue(e["injection_variability"])

    def test_safety_analysis_adds_actionable_side_effect_guidance(self):
        with patch("utils.t", side_effect=lambda key: key):
            res = utils.perform_safety_analysis(
                drugs=[{"name": "Testosterone Enanthate (IM)", "type": "Injection"}],
                user_profile={"age": 38, "weight": 95.0, "height": 170.0, "ast": 20.0, "alt": 20.0},
                is_smoker=False,
                history_vte=False,
                has_migraine=False,
                stats={"peak": 1200.0, "trough": 260.0, "avg": 760.0, "fluctuation": 52.0, "max_slope": 120.0},
                stats_b=None,
                unit_choice=data.get_primary_axis_profile()["base_unit"],
                compare_mode=False,
                checklist={},
                interactors=[],
            )
        messages = [r.get("msg", "") for r in res.get("risks", [])]
        self.assertTrue(any("risk_t_sleep_apnea" in m for m in messages))
        self.assertTrue(any("risk_t_bp_weight_lipid" in m for m in messages))
        self.assertTrue(any("risk_t_acne_management" in m for m in messages))

    def test_safety_analysis_reproductive_guidance_messages(self):
        with patch("utils.t", side_effect=lambda key: key):
            res = utils.perform_safety_analysis(
                drugs=[{"name": "Testosterone Enanthate (IM)", "type": "Injection"}],
                user_profile={
                    "age": 30, "weight": 70.0, "height": 170.0, "ast": 20.0, "alt": 20.0,
                    "has_uterus_ovaries": True, "recent_bleeding": True, "first_hrt_date": "2025-01-01"
                },
                is_smoker=False,
                history_vte=False,
                has_migraine=False,
                stats={"peak": 850.0, "trough": 320.0, "avg": 620.0, "fluctuation": 20.0, "max_slope": 80.0},
                stats_b=None,
                unit_choice=data.get_primary_axis_profile()["base_unit"],
                compare_mode=False,
                checklist={},
                interactors=[],
            )
        messages = [r.get("msg", "") for r in res.get("risks", [])]
        self.assertTrue(any("risk_repro_not_contraception" in m for m in messages))
        self.assertTrue(any("risk_repro_bleeding_persist" in m for m in messages))


if __name__ == "__main__":
    unittest.main()
