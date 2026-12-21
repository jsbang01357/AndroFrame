"""Testosterone pharmacokinetics.

Two models are used:

- `bateman_function`: one-compartment with first-order absorption, applied by
  superposition for most formulations.
- `nebido_two_compartment`: depot -> central -> peripheral ODE model, used for
  testosterone undecanoate (long-acting IM), whose release kinetics are not
  well described by superposed Bateman curves.

Internal mass balance is computed in ng/L and converted to the analyte base
unit (ng/dL, factor 0.1) before being returned.
"""

from __future__ import annotations

from dataclasses import asdict, is_dataclass
from typing import Any

import numpy as np

from app.core.drug_db import (
    ANALYTE_PROFILE,
    DRUG_DB,
    ROUTE_CONSTANTS,
    DrugInfo,
    get_nebido_2c_params,
    is_depot_undecanoate,
)

# ng/L -> ng/dL
NG_PER_L_TO_BASE_UNIT = 0.1 if ANALYTE_PROFILE["base_unit"] == "ng/dL" else 1.0


def _coerce_drug_info(value: str | DrugInfo) -> DrugInfo:
    if isinstance(value, DrugInfo):
        return value
    return DRUG_DB[value]


class HormoneAnalyzer:
    def __init__(
        self,
        user_weight: float = 70.0,
        user_age: int = 25,
        ast: float = 20.0,
        alt: float = 20.0,
        body_fat: float = 22.0,
        user_height: float = 170.0,
    ) -> None:
        self.weight = max(float(user_weight), 30.0)
        self.height = max(float(user_height), 100.0)
        self.age = int(user_age)
        self.ast = float(ast)
        self.alt = float(alt)
        self.body_fat = float(body_fat)
        self.bmi = self.weight / ((self.height / 100) ** 2)
        self.route_constants = ROUTE_CONSTANTS

    # -- personal adjustment factors -------------------------------------
    def _solve_ka_newton(self, t_peak: float, ke: float) -> float:
        if t_peak <= 0:
            return 100.0

        ka = 1.0 / (t_peak / 2.5)
        if ka <= ke:
            ka = ke * 2.0

        for _ in range(15):
            if ka <= 1e-5:
                ka = 1e-5
            f_val = t_peak * (ka - ke) - (np.log(ka) - np.log(ke))
            f_prime = t_peak - (1.0 / ka)
            if abs(f_prime) < 1e-7:
                break
            delta = f_val / f_prime
            ka = ka - delta
            if abs(delta) < 1e-5:
                break

        if ka <= ke:
            ka = ke + 0.01
        return float(ka)

    def _get_ka_ke(self, drug_info: str | DrugInfo) -> tuple[float, float]:
        info = _coerce_drug_info(drug_info)
        ke = float(np.log(2) / info.half_life)
        ka = self._solve_ka_newton(info.t_peak, ke)
        return ka, ke

    def _get_liver_metabolism_factor(self) -> float:
        limit = 40.0
        if self.ast > limit or self.alt > limit:
            excess = max(self.ast, self.alt) - limit
            factor = 1.0 + (excess / 10.0) * 0.02
            return float(min(factor, 1.2))
        return 1.0

    def _get_body_fat_adjustment(self) -> float:
        baseline_fat = 22.0
        fat_offset = (self.body_fat - baseline_fat) * 0.008
        return float(np.clip(1.0 + fat_offset, 0.8, 1.5))

    def _get_bmi_adjustment(self) -> float:
        baseline_bmi = 22.0
        bmi_offset = (self.bmi - baseline_bmi) * 0.01
        return float(np.clip(1.0 + bmi_offset, 0.9, 1.3))

    def _get_first_pass_adjustment(self, route_type: str) -> float:
        if route_type in ("Oral", "Anti-Androgen"):
            age_offset = (self.age - 25) * 0.002
            return float(np.clip(1.0 + age_offset, 0.85, 1.15))
        return 1.0

    # -- models ------------------------------------------------------------
    def bateman_function(
        self,
        t: np.ndarray,
        dose: float,
        ka: float,
        ke: float,
        f: float,
        ester_factor: float,
        route_type: str,
    ) -> np.ndarray:
        vd_const = self.route_constants.get(route_type, 4.0)
        total_volume = self.weight * vd_const * self._get_body_fat_adjustment() * self._get_bmi_adjustment()
        adjusted_f = f * self._get_first_pass_adjustment(route_type) * self._get_liver_metabolism_factor()
        effective_dose_ng = dose * adjusted_f * ester_factor * 1_000_000

        if ka == ke:
            ka = ke + 1e-5

        coefficient = (effective_dose_ng * ka) / (total_volume * (ka - ke))
        conc = coefficient * (np.exp(-ke * t) - np.exp(-ka * t))
        conc = conc * NG_PER_L_TO_BASE_UNIT
        return np.maximum(conc, 0)

    def nebido_two_compartment(
        self,
        t_hours: np.ndarray,
        dose_times_hours: list[float],
        dose_mg: float,
        f: float,
        ester_factor: float,
        route_type: str,
        drug_name: str | None = None,
        params: dict[str, float] | None = None,
    ) -> np.ndarray:
        """Depot two-compartment model solved with explicit Euler steps.

        State variables carry ng of drug:
            dA0/dt = -ka*A0
            dA1/dt =  ka*A0 - (k10+k12)*A1 + k21*A2
            dA2/dt =  k12*A1 - k21*A2
        """
        if t_hours.size == 0:
            return np.array([])

        p = get_nebido_2c_params(
            drug_name=drug_name,
            profile={"weight": self.weight, "age": self.age, "body_fat": self.body_fat},
            overrides=params,
        )
        ka = max(float(p["ka"]), 1e-6)
        k10 = max(float(p["k10"]), 1e-8)
        k12 = max(float(p["k12"]), 1e-8)
        k21 = max(float(p["k21"]), 1e-8)
        dose_scale = max(float(p.get("dose_scale", 1.0)), 1e-6)
        vc_scale = max(float(p.get("vc_scale", 1.0)), 1e-6)

        dt = float(t_hours[1] - t_hours[0]) if t_hours.size > 1 else 1.0
        if dt <= 0:
            dt = 1.0

        vd_const = self.route_constants.get(route_type, 4.0)
        vc_litres = (
            self.weight
            * vd_const
            * self._get_body_fat_adjustment()
            * self._get_bmi_adjustment()
            * vc_scale
        )
        vc_litres = max(vc_litres, 1e-6)

        effective_f = float(f) * self._get_liver_metabolism_factor()
        dose_ng = float(dose_mg) * effective_f * float(ester_factor) * 1_000_000.0 * dose_scale
        if dose_ng <= 0:
            return np.zeros_like(t_hours)

        add_at = np.zeros_like(t_hours)
        for dose_time in dose_times_hours:
            if dose_time < 0:
                continue
            idx = int(np.clip(np.searchsorted(t_hours, dose_time), 0, t_hours.size - 1))
            if idx > 0 and abs(t_hours[idx] - dose_time) > abs(t_hours[idx - 1] - dose_time):
                idx -= 1
            add_at[idx] += dose_ng

        depot = 0.0
        central = 0.0
        peripheral = 0.0
        conc = np.zeros_like(t_hours)

        for i in range(t_hours.size):
            if add_at[i] != 0:
                depot += add_at[i]

            conc[i] = max((central / vc_litres) * NG_PER_L_TO_BASE_UNIT, 0.0)

            if i == t_hours.size - 1:
                break

            d_depot = -ka * depot
            d_central = (ka * depot) - (k10 + k12) * central + (k21 * peripheral)
            d_peripheral = (k12 * central) - (k21 * peripheral)

            depot = max(depot + d_depot * dt, 0.0)
            central = max(central + d_central * dt, 0.0)
            peripheral = max(peripheral + d_peripheral * dt, 0.0)

        return conc

    # -- schedule ----------------------------------------------------------
    def simulate_schedule(
        self,
        schedule_list: list[dict[str, Any]],
        days: int = 30,
        resolution: int = 24,
        calibration_factors: dict[str, float] | None = None,
        stop_day: float | None = None,
        resume_day: float | None = None,
    ) -> tuple[np.ndarray, np.ndarray]:
        calibration_factors = calibration_factors or {}
        total_hours = float(days) * 24.0
        num_points = max(2, int(days * resolution))
        t_hours = np.linspace(0, total_hours, num_points)
        total_conc = np.zeros_like(t_hours)

        if not schedule_list:
            return t_hours / 24.0, total_conc

        for item in schedule_list:
            drug_name = item["name"]
            if drug_name not in DRUG_DB:
                continue

            dose = float(item["dose"])
            interval_days = float(item["interval"])
            if interval_days < 0.01:
                continue

            is_cycling = bool(item.get("is_cycling", False))
            offset_days = float(item.get("offset", 0.0))
            duration_days = float(item.get("duration", 1.0))
            drug_info = DRUG_DB[drug_name]
            route_type = drug_info.type
            cf = float(calibration_factors.get(route_type, 1.0))
            is_depot = is_depot_undecanoate(drug_name, route_type)

            if not is_depot:
                ka, ke = self._get_ka_ke(drug_info)

            cycle_starts = np.arange(0, total_hours, interval_days * 24.0)
            all_dose_times: list[float] = []

            for start_time in cycle_starts:
                if is_cycling:
                    for dose_day in range(int(duration_days)):
                        dose_time = start_time + (offset_days * 24.0) + (dose_day * 24.0)
                        if dose_time < total_hours:
                            all_dose_times.append(float(dose_time))
                else:
                    all_dose_times.append(float(start_time))

            if stop_day is not None:
                stop_hour = float(stop_day) * 24.0
                if resume_day is not None:
                    resume_hour = float(resume_day) * 24.0
                    all_dose_times = [dt for dt in all_dose_times if dt <= stop_hour or dt >= resume_hour]
                else:
                    all_dose_times = [dt for dt in all_dose_times if dt <= stop_hour]

            if is_depot:
                if not all_dose_times:
                    continue
                depot_conc = self.nebido_two_compartment(
                    t_hours=t_hours,
                    dose_times_hours=all_dose_times,
                    dose_mg=dose,
                    f=drug_info.bioavailability,
                    ester_factor=drug_info.ester_factor,
                    route_type=route_type,
                    drug_name=drug_name,
                    params=item.get("nebido_2c_params") if isinstance(item.get("nebido_2c_params"), dict) else None,
                )
                total_conc += depot_conc * cf
                continue

            for dose_t in all_dose_times:
                shifted_t = t_hours - dose_t
                valid_mask = shifted_t >= 0
                if not np.any(valid_mask):
                    continue
                conc = self.bateman_function(
                    shifted_t[valid_mask],
                    dose,
                    ka,
                    ke,
                    drug_info.bioavailability,
                    drug_info.ester_factor,
                    route_type=route_type,
                )
                total_conc[valid_mask] += conc * cf

        return t_hours / 24.0, total_conc


def regimen_to_legacy_dict(regimen: Any) -> dict[str, Any]:
    if hasattr(regimen, "model_dump"):
        payload = regimen.model_dump()
    elif is_dataclass(regimen):
        payload = asdict(regimen)
    else:
        payload = dict(regimen)

    return {
        "id": payload.get("id"),
        "name": payload.get("drug_name"),
        "type": payload.get("route"),
        "dose": float(payload.get("dose_mg", 0.0)),
        "interval": float(payload.get("interval_days", 1.0)),
        "offset": float(payload.get("offset_days", 0.0)),
        "duration": float(payload.get("duration_days", 1.0)),
        "is_cycling": bool(payload.get("is_cycling", False)),
        "nebido_2c_params": payload.get("nebido_2c_params"),
    }
