import json, sys
sys.path.insert(0, "backend")
from app.core.pk import HormoneAnalyzer
from app.core.metrics import summary
from app.core.safety import perform_safety_analysis, calculate_vte_risk_score, recommend_surgery_timing_days
from datetime import date

profiles = [
    {"user_weight": 70, "user_age": 30, "body_fat": 22, "user_height": 172, "ast": 20, "alt": 20},
    {"user_weight": 55, "user_age": 19, "body_fat": 30, "user_height": 158, "ast": 55, "alt": 48},
    {"user_weight": 95, "user_age": 52, "body_fat": 34, "user_height": 180, "ast": 20, "alt": 20},
]
schedules = [
    [{"name": "Testosterone Enanthate (IM)", "type": "Injection", "dose": 100.0, "interval": 7.0}],
    [{"name": "Testosterone Cypionate (IM)", "type": "Injection", "dose": 200.0, "interval": 14.0}],
    [{"name": "Testosterone Gel 1%", "type": "Transdermal", "dose": 50.0, "interval": 1.0}],
    [{"name": "Testosterone Patch", "type": "Transdermal", "dose": 4.0, "interval": 1.0}],
    [{"name": "Testosterone Undecanoate (Long-acting IM)", "type": "Injection", "dose": 1000.0, "interval": 84.0}],
    [{"name": "Oral Testosterone Undecanoate", "type": "Oral", "dose": 80.0, "interval": 1.0}],
    [
        {"name": "Testosterone Enanthate (IM)", "type": "Injection", "dose": 80.0, "interval": 7.0},
        {"name": "Testosterone Gel 1%", "type": "Transdermal", "dose": 25.0, "interval": 1.0},
    ],
]

cases = []
for pi, prof in enumerate(profiles):
    a = HormoneAnalyzer(**prof)
    for si, sched in enumerate(schedules):
        for days, res, stop, resume, cf in [
            (60, 24, None, None, {}),
            (90, 24, 20, 40, {"Injection": 1.2}),
            (30, 12, None, None, {"Transdermal": 0.8}),
        ]:
            t, y = a.simulate_schedule(sched, days=days, resolution=res,
                                       calibration_factors=cf, stop_day=stop, resume_day=resume)
            cases.append({
                "profile": prof, "schedule": sched, "days": days, "resolution": res,
                "stop_day": stop, "resume_day": resume, "calibration_factors": cf,
                "summary": summary(y.tolist(), t.tolist()),
                "n_points": len(y),
                # Sample the curve so the fixture stays small but still pins the shape.
                "samples": [float(y[i]) for i in range(0, len(y), max(1, len(y)//40))],
            })

safety_cases = []
for args in [
    dict(drug_names=["Testosterone Enanthate (IM)"], routes=["Injection"], age=30, weight_kg=70, height_cm=172,
         peak=650, trough=420, average=520, max_slope=60, fluctuation=44),
    dict(drug_names=["Testosterone Enanthate (IM)"], routes=["Injection"], age=30, weight_kg=70, height_cm=172,
         peak=1400, trough=500, average=900, max_slope=120, fluctuation=60),
    dict(drug_names=["Testosterone Gel 1%"], routes=["Transdermal"], age=45, weight_kg=95, height_cm=170,
         peak=400, trough=120, average=260, max_slope=40, fluctuation=110, is_smoker=True, history_vte=True),
    dict(drug_names=["Oral Testosterone Undecanoate"], routes=["Oral"], age=30, weight_kg=70, height_cm=172,
         ast=85, alt=70, peak=700, trough=300, average=500, max_slope=50,
         other_meds=["Ketoconazole (항진균제)", "Rifampin (결핵약)"]),
    dict(drug_names=["Testosterone Enanthate (IM)"], routes=["Injection"], age=28, weight_kg=60, height_cm=165,
         peak=800, trough=350, average=600, max_slope=70, hct=0.56, hb=19.2),
    dict(drug_names=["Testosterone Enanthate (IM)"], routes=["Injection"], age=26, weight_kg=62, height_cm=166,
         peak=700, trough=400, average=550, max_slope=55, has_uterus_ovaries=True, recent_bleeding=True,
         first_hrt_date=date(2025, 1, 1), today=date(2026, 1, 1)),
]:
    out = perform_safety_analysis(**args)
    serial = {k: (v.isoformat() if isinstance(v, date) else v) for k, v in args.items()}
    safety_cases.append({"input": serial, "output": out})

vte_cases = []
for args in [
    dict(age=30, weight_kg=70, height_cm=175, is_smoker=False, history_vte=False,
         surgery_risk_level="MEDIUM", has_oral_primary=False),
    dict(age=62, weight_kg=100, height_cm=170, is_smoker=True, history_vte=True,
         surgery_risk_level="HIGH", has_oral_primary=True, avg_level=900, peak_level=1100),
    dict(age=47, weight_kg=84, height_cm=176, is_smoker=False, history_vte=False,
         surgery_risk_level="LOW", has_oral_primary=True, avg_level=720, peak_level=950),
]:
    score, band = calculate_vte_risk_score(**args)
    for general in (True, False):
        stop, resume = recommend_surgery_timing_days(
            vte_score=score, surgery_risk_level=args["surgery_risk_level"],
            anesthesia_is_general=general, has_oral_primary=args["has_oral_primary"],
            high_hct_risk=(args.get("avg_level") or 0) >= 700)
        vte_cases.append({"input": args, "general": general, "score": score, "band": band,
                          "stop": stop, "resume": resume})

json.dump({"pk": cases, "safety": safety_cases, "vte": vte_cases},
          open("worker/tests/fixtures.json", "w", encoding="utf-8"), ensure_ascii=False)
print(f"pk={len(cases)} safety={len(safety_cases)} vte={len(vte_cases)}")
