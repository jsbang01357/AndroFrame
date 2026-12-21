import numpy as np
import data  # data.py에서 약물 DB 로드
from typing import List, Dict, Tuple, Optional, Any

class HormoneAnalyzer:
    def __init__(self, user_weight=60.0, user_age=25, ast=20.0, alt=20.0, body_fat=22.0, user_height=170.0):
        self.weight = max(float(user_weight), 30.0) # 최소 30kg 보장
        self.height = max(float(user_height), 100.0) # 최소 100cm 보장
        self.age = int(user_age)
        self.ast = float(ast)
        self.alt = float(alt)
        self.body_fat = float(body_fat)
        self.bmi = self.weight / ((self.height / 100) ** 2)
        
        # 투여 경로별 Vd 상수 (data.py에서 로드)
        self.ROUTE_CONSTANTS = data.ROUTE_CONSTANTS

    def _target_conc_scale_from_ng_per_l(self):
        """
        내부 계산(ng/L)을 현재 활성 모델의 base unit 스케일로 변환하기 위한 계수.
        - ng/L -> pg/mL : 1.0
        - ng/L -> ng/dL : 0.1
        """
        base_unit = data.get_primary_axis_profile().get("base_unit", "pg/mL")
        if base_unit == "ng/dL":
            return 0.1
        return 1.0

    def _solve_ka_newton(self, t_peak, ke):
        """
        Newton-Raphson Method를 사용한 ka 정밀 역산
        목표식: Tmax = (ln(ka) - ln(ke)) / (ka - ke)
        변형식 F(ka): Tmax * (ka - ke) - (ln(ka) - ln(ke)) = 0
        도함수 F'(ka): Tmax - (1 / ka)
        """
        if t_peak <= 0:
            return 100.0 # Instant absorption (IV Bolus-like)

        # 1. 초기 추정값 (Initial Guess)
        # 기존 Heuristic을 사용하여 근사한 값에서 시작 (수렴 속도 향상)
        ka = 1.0 / (t_peak / 2.5)
        
        # ka가 ke보다 작거나 같으면 수식이 깨지므로 강제 보정
        if ka <= ke: 
            ka = ke * 2.0

        # 2. 뉴턴-랩슨 반복 (일반적으로 5~10회 내외로 수렴)
        for _ in range(15):
            # ka가 0 이하로 떨어지는 것 방지
            if ka <= 1e-5: 
                ka = 1e-5
            
            # F(ka) 계산
            f_val = t_peak * (ka - ke) - (np.log(ka) - np.log(ke))
            
            # F'(ka) 계산
            f_prime = t_peak - (1.0 / ka)
            
            # 기울기가 0에 가까우면 발산 위험 -> 루프 중단
            if abs(f_prime) < 1e-7:
                break
                
            # Delta 계산
            delta = f_val / f_prime
            ka = ka - delta
            
            # 수렴 판정 (오차가 매우 작으면 종료)
            if abs(delta) < 1e-5:
                break
        
        # 최종 안전장치: Flip-flop kinetics 방지
        # ka가 ke보다 작아지면 그래프 개형이 이상해지므로 보정
        if ka <= ke:
            ka = ke + 0.01

        return ka

    def _get_ka_ke(self, drug_info):
        """
        약물 정보(반감기, Tmax)를 이용해 흡수상수(ka)와 제거상수(ke)를 계산
        """
        half_life_hours = drug_info.half_life
        t_peak_hours = drug_info.t_peak

        # 1. 제거 상수 (ke) = ln(2) / t_1/2
        ke = np.log(2) / half_life_hours

        # 2. 흡수 상수 (ka) - 수치해석 적용
        ka = self._solve_ka_newton(t_peak_hours, ke)

        return ka, ke

    def _get_liver_metabolism_factor(self):
        """
        간 수치(AST/ALT)에 따른 대사 효율 보정.
        """
        limit = 40.0
        if self.ast > limit or self.alt > limit:
            excess = max(self.ast, self.alt) - limit
            # 10단위 초과당 2% 농도 상승 가정 (최대 20% 보정)
            factor = 1.0 + (excess / 10.0) * 0.02
            return min(factor, 1.2)
        return 1.0

    def _get_body_fat_adjustment(self):
        """체지방률에 따른 Vd 보정 (지용성 약물)"""
        baseline_fat = 22.0
        fat_offset = (self.body_fat - baseline_fat) * 0.008
        adjustment = 1.0 + fat_offset
        return np.clip(adjustment, 0.8, 1.5)

    def _get_bmi_adjustment(self):
        """BMI에 따른 Vd 보정"""
        baseline_bmi = 22.0
        bmi_offset = (self.bmi - baseline_bmi) * 0.01
        adjustment = 1.0 + bmi_offset
        return np.clip(adjustment, 0.9, 1.3)

    def _get_first_pass_adjustment(self, route_type):
        """나이에 따른 간 대사(First-pass) 효율 변화 보정"""
        oral_routes = ["Oral", "Anti-Androgen"]
        
        if route_type in oral_routes:
            age_offset = (self.age - 25) * 0.002
            adjustment = 1.0 + age_offset
            return np.clip(adjustment, 0.85, 1.15)
        return 1.0

    def bateman_function(self, t, dose, ka, ke, f, ester_factor, route_type):
        """
        Bateman Function: C(t) 계산
        """
        vd_const = self.ROUTE_CONSTANTS.get(route_type, 4.0)
        
        fat_mod = self._get_body_fat_adjustment()
        bmi_mod = self._get_bmi_adjustment()
        
        current_total_volume = self.weight * vd_const * fat_mod * bmi_mod

        first_pass_mod = self._get_first_pass_adjustment(route_type)
        liver_func_mod = self._get_liver_metabolism_factor()
        
        adjusted_f = f * first_pass_mod * liver_func_mod
        effective_dose_ng = dose * adjusted_f * ester_factor * 1_000_000
        
        if ka == ke:
            ka = ke + 1e-5

        coefficient = (effective_dose_ng * ka) / (current_total_volume * (ka - ke))
        
        conc = coefficient * (np.exp(-ke * t) - np.exp(-ka * t))
        conc = conc * self._target_conc_scale_from_ng_per_l()
        conc = np.maximum(conc, 0)
        
        return conc

    def nebido_two_compartment(
        self,
        t_hours: np.ndarray,
        dose_times_hours: List[float],
        dose_mg: float,
        f: float,
        ester_factor: float,
        route_type: str,
        drug_name: Optional[str] = None,
        params: Optional[Dict[str, float]] = None,
    ) -> np.ndarray:
        """Nebido 전용 2-compartment + 1st-order absorption (Depot) 시뮬레이터.

        상태변수(ng 단위):
          - A0: depot (흡수 전)
          - A1: central
          - A2: peripheral

        ODE:
          dA0/dt = -ka*A0
          dA1/dt =  ka*A0 - (k10+k12)*A1 + k21*A2
          dA2/dt =  k12*A1 - k21*A2

        농도 단위:
          - 내부 질량수지는 ng/L 기준으로 계산하되,
            최종 반환은 현재 활성 모델의 base unit 스케일로 변환합니다.
            (예: base_unit=ng/dL이면 0.1 배)
        """
        if t_hours.size == 0:
            return np.array([])

        # 파라미터: data.py에서 기본/약물별/개인별 값을 조합
        p = data.get_nebido_2c_params(
            drug_name=drug_name,
            profile={
                "weight": self.weight,
                "age": self.age,
                "body_fat": self.body_fat,
            },
            overrides=params,
        )
        ka = max(float(p["ka"]), 1e-6)
        k10 = max(float(p["k10"]), 1e-8)
        k12 = max(float(p["k12"]), 1e-8)
        k21 = max(float(p["k21"]), 1e-8)
        dose_scale = max(float(p.get("dose_scale", 1.0)), 1e-6)
        vc_scale = max(float(p.get("vc_scale", 1.0)), 1e-6)

        # 시간격자(시간 단위) — simulate_schedule이 만든 t_hours는 등간격이라고 가정
        dt = float(t_hours[1] - t_hours[0]) if t_hours.size > 1 else 1.0
        if dt <= 0:
            dt = 1.0

        # 분포용적(central) — 기존 route 상수 재사용(L 단위)
        vd_const = self.ROUTE_CONSTANTS.get(route_type, 4.0)
        fat_mod = self._get_body_fat_adjustment()
        bmi_mod = self._get_bmi_adjustment()
        Vc_L = self.weight * vd_const * fat_mod * bmi_mod * vc_scale
        Vc_L = max(Vc_L, 1e-6)

        # 생체이용률/에스터/간보정(기존 로직과 일관성 유지)
        liver_mod = self._get_liver_metabolism_factor()
        effective_f = float(f) * liver_mod

        # mg -> ng (그리고 ester_factor 적용)
        dose_ng = float(dose_mg) * effective_f * float(ester_factor) * 1_000_000.0 * dose_scale
        if dose_ng <= 0:
            return np.zeros_like(t_hours)

        # 투여 이벤트를 인덱스에 매핑(가장 가까운 샘플에 추가)
        add_at = np.zeros_like(t_hours)
        for dth in dose_times_hours:
            if dth < 0:
                continue
            idx = int(np.clip(np.searchsorted(t_hours, dth), 0, t_hours.size - 1))
            # searchsorted는 '이상' 첫 지점이므로, 이전이 더 가까우면 이전으로 이동
            if idx > 0 and abs(t_hours[idx] - dth) > abs(t_hours[idx - 1] - dth):
                idx -= 1
            add_at[idx] += dose_ng

        # 상태변수
        A0 = 0.0
        A1 = 0.0
        A2 = 0.0
        conc = np.zeros_like(t_hours)

        # 단순 explicit Euler (시간격자 1시간 전후면 충분히 안정적)
        for i in range(t_hours.size):
            # 이벤트 적용
            if add_at[i] != 0:
                A0 += add_at[i]

            # 농도 기록
            conc[i] = max((A1 / Vc_L) * self._target_conc_scale_from_ng_per_l(), 0.0)

            if i == t_hours.size - 1:
                break

            dA0 = -ka * A0
            dA1 = (ka * A0) - (k10 + k12) * A1 + (k21 * A2)
            dA2 = (k12 * A1) - (k21 * A2)

            A0 = max(A0 + dA0 * dt, 0.0)
            A1 = max(A1 + dA1 * dt, 0.0)
            A2 = max(A2 + dA2 * dt, 0.0)

        return conc

    def simulate_schedule(
        self, 
        schedule_list: List[Dict[str, Any]], 
        days: int = 30, 
        resolution: int = 100, 
        calibration_factors: Optional[Dict[str, float]] = None, 
        stop_day: Optional[int] = None, 
        resume_day: Optional[int] = None
    ) -> Tuple[np.ndarray, np.ndarray]:
        """
        전체 스케줄 시뮬레이션 (중첩 원리)
        :param resume_day: 투약 재개일 (중단 후 다시 시작하는 날짜)
        """
        if calibration_factors is None:
            calibration_factors = {}

        total_hours = days * 24
        num_points = int(days * resolution)
        
        t_hours = np.linspace(0, total_hours, num_points)
        total_conc = np.zeros_like(t_hours)

        if not schedule_list:
            return t_hours / 24, total_conc

        for item in schedule_list:
            drug_name = item['name']
            dose = item['dose']
            interval_days = float(item['interval'])
            
            # [Safety Check] interval이 0이거나 너무 작으면 연산량 폭증으로 앱이 멈출 수 있음
            if interval_days < 0.01:
                continue
            
            is_cycling = item.get('is_cycling', False)
            offset_days = item.get('offset', 0.0)
            duration_days = item.get('duration', 1.0)
            
            if drug_name not in data.DRUG_DB:
                continue
                
            drug_info = data.DRUG_DB[drug_name]
            route_type = drug_info.type
            
            cf = calibration_factors.get(route_type, 1.0)

            f = drug_info.bioavailability
            ef = drug_info.ester_factor
            drug_name_l = str(drug_name).lower()
            is_nebido = (
                ("nebido" in drug_name_l)
                or ("testosterone undecanoate" in drug_name_l)
                or ("undecanoate" in drug_name_l and route_type == "Injection")
            )

            if not is_nebido:
                # [핵심] 여기서 Newton Method가 적용된 값을 받아옵니다.
                ka, ke = self._get_ka_ke(drug_info)

            cycle_starts = np.arange(0, total_hours, interval_days * 24)
            all_dose_times = []
            
            for start_time in cycle_starts:
                if is_cycling:
                    for d in range(int(duration_days)):
                        dose_time = start_time + (offset_days * 24) + (d * 24)
                        if dose_time < total_hours:
                            all_dose_times.append(dose_time)
                else:
                    all_dose_times.append(start_time)

            if stop_day is not None:
                if resume_day is not None:
                    all_dose_times = [dt for dt in all_dose_times if dt <= stop_day * 24 or dt >= resume_day * 24]
                else:
                    all_dose_times = [dt for dt in all_dose_times if dt <= stop_day * 24]

            for dose_t in all_dose_times:
                if is_nebido:
                    pass
                else:
                    shifted_t = t_hours - dose_t
                    valid_mask = shifted_t >= 0
                    
                    if np.any(valid_mask):
                        conc = self.bateman_function(
                            shifted_t[valid_mask], dose, ka, ke, f, ef,
                            route_type=route_type
                        )
                        total_conc[valid_mask] += (conc * cf)

            if is_nebido and all_dose_times:
                nebido_params = item.get("nebido_2c_params")
                nebido_conc = self.nebido_two_compartment(
                    t_hours=t_hours,
                    dose_times_hours=all_dose_times,
                    dose_mg=dose,
                    f=f,
                    ester_factor=ef,
                    route_type=route_type,
                    drug_name=drug_name,
                    params=nebido_params if isinstance(nebido_params, dict) else None,
                )
                total_conc += (nebido_conc * cf)
        
        return t_hours / 24, total_conc

    def calculate_calibration_factor(self, schedule_list, lab_day, lab_value, target_route="Injection", current_factors=None):
        if lab_value <= 0:
            return 1.0
        if current_factors is None:
            current_factors = {}
        
        calc_factors = current_factors.copy()
        calc_factors[target_route] = 1.0

        other_schedule = [d for d in schedule_list if d['name'] in data.DRUG_DB and data.DRUG_DB[d['name']].type != target_route]
        t_sim, c_other = self.simulate_schedule(other_schedule, days=lab_day + 1, resolution=24, calibration_factors=calc_factors)
        
        target_schedule = [d for d in schedule_list if d['name'] in data.DRUG_DB and data.DRUG_DB[d['name']].type == target_route]
        _, c_target = self.simulate_schedule(target_schedule, days=lab_day + 1, resolution=24, calibration_factors={target_route: 1.0})
        
        # [핵심] 잔류 농도(Trough) 탐색 로직 추가
        # lab_day 근처(0.5일 전 ~ 0.1일 후)에서 전체 농도가 가장 낮은 지점을 찾습니다.
        window_mask = (t_sim >= max(0, lab_day - 0.5)) & (t_sim <= lab_day + 0.1)
        
        if np.any(window_mask):
            c_total = c_other + c_target
            # 윈도우 내에서 가장 낮은 농도 시점의 인덱스 추출
            trough_rel_idx = np.argmin(c_total[window_mask])
            actual_idx = np.where(window_mask)[0][trough_rel_idx]
            conc_other = c_other[actual_idx]
            conc_target = c_target[actual_idx]
        else:
            idx = (np.abs(t_sim - lab_day)).argmin()
            conc_other = c_other[idx]
            conc_target = c_target[idx]
        
        if conc_target < 0.1:
            return 1.0
            
        new_factor = (lab_value - conc_other) / conc_target
        return np.clip(new_factor, 0.1, 5.0)

    def calculate_weighted_calibration_factor(self, schedule_list, lab_history, target_route="Injection", current_factors=None):
        if not lab_history:
            return 1.0

        factors = []
        weights = []

        for record in lab_history:
            k = self.calculate_calibration_factor(schedule_list, record['day'], record['value'], target_route, current_factors)
            factors.append(k)
            weights.append(np.exp(record['day'] / 14.0))

        if not factors:
            return 1.0

        return np.average(factors, weights=weights)

    def _normalize_lab_history(self, lab_history_by_route):
        """
        입력 형식을 route별 랩 포인트 dict로 정규화.
        지원:
        - {"Injection": [{"day": 14, "value": 500}, ...], ...}
        - {"Injection": [(14, 500), ...], ...}
        """
        if not isinstance(lab_history_by_route, dict):
            return {}

        normalized = {}
        for route, points in lab_history_by_route.items():
            if not isinstance(points, list):
                continue
            clean = []
            for p in points:
                if isinstance(p, dict) and "day" in p and "value" in p:
                    try:
                        clean.append({"day": float(p["day"]), "value": float(p["value"])})
                    except (TypeError, ValueError):
                        continue
                elif isinstance(p, (list, tuple)) and len(p) >= 2:
                    try:
                        clean.append({"day": float(p[0]), "value": float(p[1])})
                    except (TypeError, ValueError):
                        continue
            if clean:
                clean.sort(key=lambda x: x["day"])
                normalized[route] = clean
        return normalized

    def _flatten_lab_points(self, normalized_lab_history):
        points = []
        for route_points in normalized_lab_history.values():
            for p in route_points:
                points.append((float(p["day"]), float(p["value"])))
        points.sort(key=lambda x: x[0])
        return points

    def auto_calibrate_from_lab_data(
        self,
        schedule_list,
        lab_history_by_route,
        initial_factors=None,
        max_iters=4,
        tolerance=1e-3,
        resolution=24,
        sim_days=None,
    ):
        """
        실제 랩데이터 기반 자동 보정 루프.
        반환:
        {
          "factors": {...},
          "iterations": int,
          "converged": bool,
          "max_delta_last_iter": float,
          "rmse_before": float|None,
          "rmse_after": float|None,
          "rmse_improvement": float|None,
          "rmse_improvement_pct": float|None,
          "per_route": {route: {...}}
        }
        """
        import utils  # Local import to avoid circular dependency at module load time.

        normalized = self._normalize_lab_history(lab_history_by_route)
        if not normalized:
            return {
                "factors": dict(initial_factors or {}),
                "iterations": 0,
                "converged": True,
                "max_delta_last_iter": 0.0,
                "rmse_before": None,
                "rmse_after": None,
                "rmse_improvement": None,
                "rmse_improvement_pct": None,
                "per_route": {},
            }

        factors = dict(initial_factors or {})
        for route in normalized.keys():
            factors.setdefault(route, 1.0)

        all_points = self._flatten_lab_points(normalized)
        if sim_days is None:
            max_lab_day = int(max(p[0] for p in all_points)) if all_points else 30
            sim_days = max(30, max_lab_day + 7)

        t_before, y_before = self.simulate_schedule(
            schedule_list,
            days=int(sim_days),
            resolution=int(resolution),
            calibration_factors=factors,
        )
        rmse_before = utils.calculate_rmse(t_before, y_before, all_points)

        converged = False
        max_delta_last_iter = 0.0
        route_report = {}

        for it in range(max(int(max_iters), 1)):
            prev = factors.copy()

            for route, points in normalized.items():
                old_k = float(prev.get(route, 1.0))
                new_k = float(self.calculate_weighted_calibration_factor(
                    schedule_list,
                    points,
                    target_route=route,
                    current_factors=factors,
                ))
                factors[route] = new_k
                route_report[route] = {
                    "old_factor": old_k,
                    "new_factor": new_k,
                    "delta": new_k - old_k,
                    "labs": len(points),
                }

            deltas = [abs(float(factors[r]) - float(prev.get(r, 1.0))) for r in normalized.keys()]
            max_delta_last_iter = max(deltas) if deltas else 0.0
            if max_delta_last_iter < float(tolerance):
                converged = True
                iterations = it + 1
                break
        else:
            iterations = max(int(max_iters), 1)

        t_after, y_after = self.simulate_schedule(
            schedule_list,
            days=int(sim_days),
            resolution=int(resolution),
            calibration_factors=factors,
        )
        rmse_after = utils.calculate_rmse(t_after, y_after, all_points)

        rmse_improvement = None
        rmse_improvement_pct = None
        if rmse_before is not None and rmse_after is not None:
            rmse_improvement = float(rmse_before - rmse_after)
            if rmse_before > 1e-9:
                rmse_improvement_pct = float((rmse_improvement / rmse_before) * 100.0)

        return {
            "factors": factors,
            "iterations": iterations,
            "converged": converged,
            "max_delta_last_iter": float(max_delta_last_iter),
            "rmse_before": rmse_before,
            "rmse_after": rmse_after,
            "rmse_improvement": rmse_improvement,
            "rmse_improvement_pct": rmse_improvement_pct,
            "per_route": route_report,
        }

# 단위 변환 유틸리티
def convert_pg_to_pmol(pg_ml):
    return pg_ml * 3.671

def convert_pmol_to_pg(pmol_l):
    return pmol_l / 3.671
