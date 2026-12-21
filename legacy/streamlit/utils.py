import datetime
import numpy as np
import json
import os
import data
from datetime import datetime, timedelta, date

"""
AndroFrame Utilities Module
- Unit conversion logic (primary axis)
- Formatting helpers for UI
- Medical index calculators
"""

# -----------------------------------------------------------------------------
# 0. Internationalization (i18n)
# -----------------------------------------------------------------------------

def _load_translations():
    """Load translation data from i18n.json"""
    try:
        base_path = os.path.dirname(__file__)
        file_path = os.path.join(base_path, "i18n.json")
        with open(file_path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError) as e:
        print(f"[utils] Failed to load i18n.json: {type(e).__name__}: {e}")
        return {}

TRANSLATIONS = _load_translations()

def t(key):
    """
    Translate a key based on the current session language.
    Default to KO if not set.
    """
    import streamlit as st
    lang = st.session_state.get("lang", "KO")
    # Fallback logic: Selected Lang -> KO -> Key itself
    lang_dict = TRANSLATIONS.get(lang, TRANSLATIONS.get("KO", {}))
    return lang_dict.get(key, key)

def get_localized_desc(drug_info):
    """Get drug description based on language"""
    import streamlit as st
    lang = st.session_state.get("lang", "KO")
    if lang == "EN" and drug_info.desc_en:
        return drug_info.desc_en
    return drug_info.desc

def get_localized_warning(drug_info):
    """Get drug warning message based on language"""
    import streamlit as st
    lang = st.session_state.get("lang", "KO")
    # Note: DrugInfo currently uses warning_msg for both languages or handles it via i18n
    return drug_info.warning_msg

def get_localized_surg_desc(surg_info):
    """Get surgery description based on language"""
    import streamlit as st
    lang = st.session_state.get("lang", "KO")
    if lang == "EN":
        return surg_info.get("desc_en", surg_info.get("desc", ""))
    return surg_info.get("desc", "")


# -----------------------------------------------------------------------------
# 1. Unit Converters (Medical Standards)
# -----------------------------------------------------------------------------

def convert_e2_unit(value, target_unit="pg/mL"):
    """
    Backward-compatible wrapper.
    Prefer convert_primary_unit() for new code.
    """
    return convert_primary_unit(value, target_unit)

def convert_back_from_pmol(value_pmol):
    """Backward-compatible wrapper. Prefer convert_primary_to_base()."""
    return convert_primary_to_base(value_pmol, source_unit="pmol/L")


def convert_primary_unit(value, target_unit=None):
    """
    Convert primary-axis concentration from base unit to requested unit.
    """
    profile = data.get_primary_axis_profile()
    base_unit = profile["base_unit"]
    alt_unit = profile["alt_unit"]
    factor = profile["base_to_alt_factor"]
    target = target_unit or base_unit

    if target == alt_unit:
        return value * factor
    if target == base_unit:
        return value
    return value


def convert_primary_to_base(value, source_unit=None):
    """
    Convert primary-axis concentration to base unit.
    """
    profile = data.get_primary_axis_profile()
    base_unit = profile["base_unit"]
    alt_unit = profile["alt_unit"]
    factor = profile["base_to_alt_factor"]
    source = source_unit or base_unit

    if source == alt_unit:
        return value / factor
    if source == base_unit:
        return value
    return value

# -----------------------------------------------------------------------------
# 2. Statistics & Analysis Helpers
# -----------------------------------------------------------------------------

def calculate_stats(concentration_array, t_days=None):
    """
    농도 배열에서 임상적으로 의미 있는 통계 추출
    초기 상승 단계(0에서 시작)와 투약 중단 후 하강 단계를 제외한 '유지기(Steady State)' 기준의 통계를 반환합니다.
    """
    if len(concentration_array) == 0:
        return {"peak": 0, "trough": 0, "avg": 0, "fluctuation": 0, "max_slope": 0}

    peak = max(concentration_array)
    if peak <= 0:
        return {"peak": 0, "trough": 0, "avg": 0, "fluctuation": 0, "max_slope": 0}

    # [NEW] 최대 변화율(Slope) 계산 (단위: pg/mL per Day)
    max_slope = 0
    if t_days is not None and len(t_days) > 1:
        dy = np.diff(concentration_array)
        dt = np.diff(t_days)
        # 절대값 기준 가장 가파른 기울기 추출
        max_slope = np.max(np.abs(dy / dt))

    # 1. 유지기 구간 추출 (첫 피크 도달 시점 ~ 마지막 피크 도달 시점)
    # 초기 0부터 상승하는 구간을 제외하기 위해 첫 번째 피크 근처(99%) 도달 시점을 찾음
    first_peak_idx = 0
    for i, val in enumerate(concentration_array):
        if val >= peak * 0.99:
            first_peak_idx = i
            break
    
    # 마지막 피크 도달 시점을 찾아 수술 모드 등의 중단 이후 하강 구간을 제외
    last_peak_idx = first_peak_idx
    for i in range(len(concentration_array) - 1, -1, -1):
        if concentration_array[i] >= peak * 0.99:
            last_peak_idx = i
            break
    
    # 유지기 배열 설정 (피크가 하나인 경우 그 이후 전체를 대상으로 함)
    if first_peak_idx == last_peak_idx:
        steady_state_array = concentration_array[first_peak_idx:]
    else:
        steady_state_array = concentration_array[first_peak_idx:last_peak_idx + 1]

    trough = min(steady_state_array) if len(steady_state_array) > 0 else peak
    avg = sum(steady_state_array) / len(steady_state_array) if len(steady_state_array) > 0 else peak
    
    # 변동 지수 (Fluctuation Index): (Peak - Trough) / Average
    fluctuation = ((peak - trough) / avg * 100) if avg > 0 else 0
    
    return {
        "peak": peak,
        "trough": trough,
        "avg": avg,
        "fluctuation": fluctuation,
        "max_slope": max_slope
    }

def calculate_rmse(t_days, y_conc, lab_points):
    """
    예측 곡선(t_days, y_conc)과 실제 측정 점들(lab_points) 사이의 RMSE 계산
    :param lab_points: list of (day, value) tuples
    """
    if not lab_points:
        return None
    
    sq_errors = []
    for day, val in lab_points:
        # 시뮬레이션 시간축에서 검사일과 가장 가까운 인덱스 찾기
        idx = (np.abs(t_days - day)).argmin()
        prediction = y_conc[idx]
        sq_errors.append((prediction - val) ** 2)
    
    if not sq_errors:
        return None
        
    return np.sqrt(np.mean(sq_errors))

def check_slope_risk(slope, current_conc):
    """
    농도 변화율(Slope)이 임상적으로 위험한 수준인지 판별
    :param slope: 변화율 (pg/mL per day)
    :param current_conc: 현재 농도 (pg/mL)
    """
    analyte = data.get_primary_axis_profile()

    # 모델별 절대 변화량 기준(legacy key name 유지)
    abs_threshold = float(analyte.get("slope_threshold_pg_per_day", 1000.0))
    absolute_risk = abs(slope) > abs_threshold
    
    # 기준 2: 상대 변화율
    # 농도가 낮을 때는 작은 변화도 크게 느껴질 수 있음
    rel_threshold = 0.35
    if current_conc > 0:
        relative_risk = (abs(slope) / current_conc) > rel_threshold
    else:
        relative_risk = False
        
    return absolute_risk or relative_risk

def calculate_vte_risk_score(profile, is_smoker, history_vte, surgery_risk_level, has_oral_primary, avg_level=None, peak_level=None):
    """
    임상 지침을 기반으로 한 간이 VTE(혈전증) 위험 점수 계산
    """
    score = 0
    
    # 1. BMI (25 이상 +1, 30 이상 +2)
    bmi = profile['weight'] / ((profile['height'] / 100) ** 2)
    if bmi >= 30: score += 2
    elif bmi >= 25: score += 1
    
    # 2. 흡연 (+2)
    if is_smoker: score += 2
    
    # 3. 나이
    if profile['age'] >= 60:
        score += 2
    elif profile['age'] >= 45:
        score += 1
    
    # 4. 과거력/가족력 (+3)
    if history_vte: score += 3
    
    # 5. 수술 자체의 위험도
    risk_map = {"HIGH": 3, "MEDIUM": 2, "LOW": 1}
    score += risk_map.get(surgery_risk_level, 0)
    
    # 6. 경구 제형 사용 여부 (+1)
    has_oral_primary = bool(has_oral_primary)
    if has_oral_primary:
        score += 1

    # 7. 고농도 노출 기반 Hct 위험 프록시
    analyte = data.get_primary_axis_profile()
    hct_risk_avg = float(analyte.get("hct_risk_avg", 700.0))
    hct_high_avg = float(analyte.get("hct_high_avg", 850.0))
    peak_warn = float(analyte.get("peak_warn", 1000.0))
    if avg_level is not None:
        if avg_level >= hct_high_avg:
            score += 2
        elif avg_level >= hct_risk_avg:
            score += 1
    if peak_level is not None and peak_level >= peak_warn:
        score += 1
    
    # 등급 판정
    if score <= 3: return score, t("risk_low"), "green"
    if score <= 5: return score, t("risk_mod"), "orange"
    if score <= 7: return score, t("risk_high"), "red"
    return score, t("risk_vhigh"), "#8B0000"


def recommend_surgery_timing_days(vte_score, surgery_risk_level, anesthesia_is_general, has_oral_primary, high_hct_risk=False):
    """
    모델별 중단/재개 권장 일수 계산.
    반환: (stop_days, resume_days)
    """
    analyte = data.get_primary_axis_profile()
    stop_moderate = int(analyte.get("surgery_stop_moderate_days", 3))
    stop_high = int(analyte.get("surgery_stop_high_days", 7))
    resume_default = int(analyte.get("surgery_resume_default_days", 3))
    resume_general = int(analyte.get("surgery_resume_general_days", 5))
    resume_high = int(analyte.get("surgery_resume_high_days", 7))
    resume_very_high = int(analyte.get("surgery_resume_very_high_days", 10))

    stop_days = 0
    if surgery_risk_level == "HIGH" or vte_score >= 7 or high_hct_risk:
        stop_days = stop_high
    elif vte_score >= 5 or anesthesia_is_general:
        stop_days = stop_moderate

    if has_oral_primary and vte_score >= 4:
        stop_days = max(stop_days, 5)

    resume_days = resume_general if anesthesia_is_general else resume_default
    if surgery_risk_level == "HIGH":
        resume_days = max(resume_days, resume_high)
    if vte_score >= 7 or high_hct_risk:
        resume_days = max(resume_days, resume_very_high)

    return stop_days, resume_days


def is_high_hct_proxy(avg_level_base):
    """Main surgery flow에서 사용하는 Hct proxy 판정 헬퍼."""
    if avg_level_base is None:
        return False
    analyte = data.get_primary_axis_profile()
    hct_risk_avg = float(analyte.get("hct_risk_avg", 700.0))
    return float(avg_level_base) >= hct_risk_avg


def evaluate_hct_hb_risk(profile, stats=None, unit_choice=None, drugs=None):
    """
    Hct/Hb(직접값) + T 노출 프록시(간접값)를 통합 평가.
    """
    analyte = data.get_primary_axis_profile()
    base_unit = analyte.get("base_unit", "ng/dL")
    unit = unit_choice or base_unit

    hct_warn = float(analyte.get("hct_warn_fraction", 0.50))
    hct_critical = float(analyte.get("hct_critical_fraction", 0.54))
    hb_warn = float(analyte.get("hb_warn_g_dl", 16.5))
    hb_critical = float(analyte.get("hb_critical_g_dl", 18.5))
    hct_risk_avg = float(analyte.get("hct_risk_avg", 700.0))
    hct_high_avg = float(analyte.get("hct_high_avg", 850.0))
    peak_warn = float(analyte.get("peak_warn", 1000.0))
    trough_warn = float(analyte.get("trough_warn", 300.0))
    inj_fluct_warn = float(analyte.get("injection_fluct_warn_pct", 45.0))

    p = profile or {}
    hct_val = p.get("hct")
    hb_val = p.get("hb")
    try:
        hct_val = None if hct_val in ("", None) else float(hct_val)
    except (TypeError, ValueError):
        hct_val = None
    try:
        hb_val = None if hb_val in ("", None) else float(hb_val)
    except (TypeError, ValueError):
        hb_val = None

    avg_base = None
    peak_base = None
    trough_base = None
    fluctuation = 0.0
    if isinstance(stats, dict):
        avg_v = stats.get("avg")
        peak_v = stats.get("peak")
        trough_v = stats.get("trough")
        fluctuation = float(stats.get("fluctuation", 0.0) or 0.0)
        if avg_v is not None:
            avg_base = avg_v if unit == base_unit else convert_primary_to_base(avg_v, source_unit=unit)
        if peak_v is not None:
            peak_base = peak_v if unit == base_unit else convert_primary_to_base(peak_v, source_unit=unit)
        if trough_v is not None:
            trough_base = trough_v if unit == base_unit else convert_primary_to_base(trough_v, source_unit=unit)

    has_injection = False
    if isinstance(drugs, list):
        has_injection = any(str(d.get("type", "")).startswith("Injection") for d in drugs)

    level = "NORMAL"
    reasons = []

    if hct_val is not None:
        if hct_val >= hct_critical:
            level = "CRITICAL"
            reasons.append(f"Hct {hct_val:.2f} >= {hct_critical:.2f}")
        elif hct_val >= hct_warn:
            level = "HIGH"
            reasons.append(f"Hct {hct_val:.2f} >= {hct_warn:.2f}")

    if hb_val is not None:
        if hb_val >= hb_critical:
            level = "CRITICAL"
            reasons.append(f"Hb {hb_val:.1f} >= {hb_critical:.1f} g/dL")
        elif hb_val >= hb_warn and level != "CRITICAL":
            level = "HIGH"
            reasons.append(f"Hb {hb_val:.1f} >= {hb_warn:.1f} g/dL")

    proxy_flag = False
    if avg_base is not None:
        if avg_base >= hct_high_avg:
            proxy_flag = True
            level = "CRITICAL" if level == "NORMAL" else level
            reasons.append(f"T avg {avg_base:.0f} >= {hct_high_avg:.0f} {base_unit}")
        elif avg_base >= hct_risk_avg and level == "NORMAL":
            proxy_flag = True
            level = "HIGH"
            reasons.append(f"T avg {avg_base:.0f} >= {hct_risk_avg:.0f} {base_unit}")

    injection_variability = bool(
        has_injection and (
            fluctuation >= inj_fluct_warn or
            (peak_base is not None and trough_base is not None and peak_base >= peak_warn and trough_base <= trough_warn)
        )
    )

    if level == "CRITICAL":
        label = t("hct_status_critical")
    elif level == "HIGH":
        label = t("hct_status_high")
    else:
        label = t("hct_status_ok")

    summary = f"{label}"
    if reasons:
        summary = f"{label} ({'; '.join(reasons)})"

    return {
        "level": level,
        "label": label,
        "summary": summary,
        "hct": hct_val,
        "hb": hb_val,
        "proxy_flag": proxy_flag,
        "injection_variability": injection_variability,
        "thresholds": {
            "hct_warn": hct_warn,
            "hct_critical": hct_critical,
            "hb_warn": hb_warn,
            "hb_critical": hb_critical,
        },
    }

def get_monitoring_messages(drugs, checklist=None):
    """
    처방된 약물 및 체크리스트에 따른 필수 검사 항목을 마크다운 표 형태로 반환
    """
    if checklist is None: checklist = {}
    
    # 중복 제거를 위해 딕셔너리 사용 {약물명: 검사항목}
    monitoring_map = {}

    # Protocol 1 (Drugs)
    for drug in drugs:
        if drug['name'] in data.DRUG_DB:
            db_info = data.DRUG_DB[drug['name']]
            if db_info.monitoring:
                if drug['name'] not in monitoring_map:
                    monitoring_map[drug['name']] = ', '.join(db_info.monitoring)

    if not monitoring_map:
        return None

    # 마크다운 표 생성
    md_table = f"| {t('monitor_table_header_drug')} | {t('monitor_table_header_exams')} |\n| :--- | :--- |\n"
    for name, exams in monitoring_map.items():
        md_table += f"| **{name}** | {exams} |\n"
        
    return md_table

def check_drug_interactions(current_schedule, other_meds_list):
    """
    current_schedule: 사용자가 복용 중인 HRT 약물 리스트
    other_meds_list: 사용자가 선택한 병용 약물 (예: ['Grapefruit', 'Rifampin'])
    """
    warnings = []
    
    # 1. 사용자의 호르몬 약물 특성 파악 (활성 모델 기준)
    has_primary_axis_hormone = False
    has_spiro = False
    interaction_map = {**data.INTERACTION_DB, **data.SPECIAL_INTERACTION_DB}
    
    for d in current_schedule:
        name = d.get('name')
        if name in data.DRUG_DB:
            drug_type = data.DRUG_DB[name].type
            if data.is_primary_axis_route(drug_type):
                has_primary_axis_hormone = True
            if name == 'Spironolactone':
                has_spiro = True
    
    for med_name in other_meds_list:
        if med_name not in interaction_map:
            continue
            
        interactor = interaction_map[med_name]
        m_type = interactor['type']
        
        # [Logic A] CYP3A4 상호작용 (활성 호르몬 축)
        if has_primary_axis_hormone:
            if m_type == "CYP3A4_INHIBITOR":
                warnings.append({
                    "level": "MEDIUM",
                    "title": t("ddi_inhibitor_title").format(med_name=med_name),
                    "msg": t("ddi_inhibitor_msg_t").format(med_name=med_name)
                })
            elif m_type == "CYP3A4_INDUCER":
                warnings.append({
                    "level": "HIGH",
                    "title": t("ddi_inducer_title").format(med_name=med_name),
                    "msg": t("ddi_inducer_msg_t").format(med_name=med_name)
                })
        
        # [Logic B] 칼륨/신장 상호작용 (스피로노락톤)
        if has_spiro:
            if m_type in ["K_SPARING", "RENAL_STRESS"]:
                warnings.append({
                    "level": "CRITICAL",
                    "title": t("ddi_spiro_title").format(med_name=med_name),
                    "msg": t("ddi_spiro_msg").format(med_name=med_name)
                })

    return warnings

def perform_safety_analysis(drugs, user_profile, is_smoker, history_vte, has_migraine, stats, stats_b, unit_choice, compare_mode, checklist=None, interactors=None):
    """
    종합적인 임상 안전성 분석 수행 (VTE, 간 독성, 급격한 농도 변화 등)
    """
    if checklist is None:
        checklist = {}
    risk_messages = []
    analyte = data.get_primary_axis_profile()
    base_unit = analyte["base_unit"]
    target_min = analyte["target_min_pg"]
    target_max = analyte["target_max_pg"]
    user_age = int(user_profile.get("age", 25))

    if not stats:
        return {"risks": [], "monotherapy": None, "bone_risk": False}

    def _to_base(v):
        return v if unit_choice == base_unit else convert_primary_to_base(v, source_unit=unit_choice)

    peak_base = _to_base(stats["peak"])
    trough_base = _to_base(stats["trough"])
    avg_base = _to_base(stats["avg"])
    slope_base = _to_base(stats["max_slope"])
    is_slope_risky = check_slope_risk(slope_base, max(avg_base, 1e-6))

    peak_warn = float(analyte.get("peak_warn", 1000.0))
    peak_critical = float(analyte.get("peak_critical", 1300.0))
    trough_warn = float(analyte.get("trough_warn", 250.0))
    hct_risk_avg = float(analyte.get("hct_risk_avg", 700.0))
    hct_high_avg = float(analyte.get("hct_high_avg", 850.0))
    inj_fluct_warn = float(analyte.get("injection_fluct_warn_pct", 45.0))
    bmi = 0.0
    try:
        h_cm = float(user_profile.get("height", 170.0))
        w_kg = float(user_profile.get("weight", 60.0))
        bmi = w_kg / ((h_cm / 100.0) ** 2) if h_cm > 0 else 0.0
    except (TypeError, ValueError, ZeroDivisionError):
        bmi = 0.0

    if peak_base > peak_critical:
        risk_messages.append({"level": "CRITICAL", "msg": t("risk_t_peak_high").format(limit=int(peak_critical), unit=base_unit)})
    elif peak_base > peak_warn:
        risk_messages.append({"level": "HIGH", "msg": t("risk_t_peak_high").format(limit=int(peak_warn), unit=base_unit)})

    if avg_base > hct_high_avg:
        risk_messages.append({"level": "CRITICAL", "msg": t("risk_t_polycythemia")})
    elif avg_base > hct_risk_avg:
        risk_messages.append({"level": "HIGH", "msg": t("risk_t_polycythemia")})

    if is_smoker and user_age >= 40 and peak_base > target_max:
        risk_messages.append({"level": "HIGH", "msg": t("risk_t_cardiometabolic")})

    if history_vte and peak_base > target_max:
        risk_messages.append({"level": "HIGH", "msg": t("risk_t_vte_history")})

    if trough_base < trough_warn or is_slope_risky:
        reason = []
        if trough_base < trough_warn:
            reason.append(t("reason_low_trough_t"))
        if is_slope_risky:
            reason.append(t("reason_high_slope"))
        risk_messages.append({"level": "MEDIUM", "msg": t("risk_mood_swing").format(reasons=", ".join(reason))})

    monotherapy_status = None
    if target_min <= avg_base <= target_max:
        monotherapy_status = {"type": "success", "msg": t("monotherapy_t_in_range")}
    elif avg_base < target_min:
        monotherapy_status = {"type": "warning", "msg": t("monotherapy_t_low")}
    elif avg_base > (target_max + 150):
        monotherapy_status = {"type": "warning", "msg": t("monotherapy_t_high")}

    bone_risk = trough_base < 200
    bone_risk_msg = t("bone_risk_t")

    hct_eval = evaluate_hct_hb_risk(user_profile, stats=stats, unit_choice=unit_choice, drugs=drugs)
    if hct_eval["level"] == "CRITICAL":
        risk_messages.append({"level": "CRITICAL", "msg": t("risk_hct_direct_critical").format(summary=hct_eval["summary"])})
    elif hct_eval["level"] == "HIGH":
        risk_messages.append({"level": "HIGH", "msg": t("risk_hct_direct_high").format(summary=hct_eval["summary"])})
    if hct_eval["injection_variability"]:
        risk_messages.append({"level": "MEDIUM", "msg": t("risk_hct_injection_hint")})

    # 추가 부작용 프로파일 (행동 지침 포함)
    if bmi >= 30 and (peak_base > peak_warn or avg_base > target_max):
        risk_messages.append({"level": "HIGH", "msg": t("risk_t_sleep_apnea")})

    if avg_base > target_max or peak_base > peak_warn or bmi >= 27:
        risk_messages.append({"level": "MEDIUM", "msg": t("risk_t_bp_weight_lipid")})

    if peak_base > peak_warn or float(stats.get("fluctuation", 0.0) or 0.0) >= inj_fluct_warn:
        risk_messages.append({"level": "MEDIUM", "msg": t("risk_t_acne_management")})

    if any("gel" in str(d.get("name", "")).lower() for d in drugs):
        risk_messages.append({"level": "MEDIUM", "msg": t("risk_t_gel_secondary_exposure")})

    # 예방의학/생식 관련 가이드
    has_uterus_ovaries = bool(user_profile.get("has_uterus_ovaries", False))
    recent_bleeding = bool(user_profile.get("recent_bleeding", False))
    if has_uterus_ovaries:
        risk_messages.append({"level": "MEDIUM", "msg": t("risk_repro_not_contraception")})

        first_hrt = user_profile.get("first_hrt_date")
        months_on_hrt = None
        if isinstance(first_hrt, datetime):
            months_on_hrt = max(0.0, (datetime.now().date() - first_hrt.date()).days / 30.44)
        elif isinstance(first_hrt, date):
            months_on_hrt = max(0.0, (datetime.now().date() - first_hrt).days / 30.44)
        elif isinstance(first_hrt, str):
            try:
                first_dt = datetime.fromisoformat(first_hrt).date()
                months_on_hrt = max(0.0, (datetime.now().date() - first_dt).days / 30.44)
            except ValueError:
                months_on_hrt = None

        if months_on_hrt is not None:
            if recent_bleeding and months_on_hrt >= 6.0:
                risk_messages.append({
                    "level": "HIGH",
                    "msg": t("risk_repro_bleeding_persist").format(months=int(months_on_hrt))
                })
            elif recent_bleeding:
                risk_messages.append({
                    "level": "MEDIUM",
                    "msg": t("risk_repro_bleeding_early").format(months=int(months_on_hrt))
                })

    ast_val = user_profile.get("ast", 20.0)
    alt_val = user_profile.get("alt", 20.0)
    if ast_val > 40 or alt_val > 40:
        risk_messages.append({"level": "HIGH", "msg": t("liver_risk").format(ast=ast_val, alt=alt_val)})

    if interactors:
        interaction_warnings = check_drug_interactions(drugs, interactors)
        for w in interaction_warnings:
            risk_messages.append({"level": w["level"], "msg": f"**{w['title']}**: {w['msg']}"})

    return {
        "risks": risk_messages,
        "monotherapy": monotherapy_status,
        "bone_risk": bone_risk,
        "bone_risk_msg": bone_risk_msg,
    }

def get_reliability_info(rmse, unit_choice="pg/mL"):
    """
    RMSE 수치에 따른 모델 신뢰도 등급 및 색상 반환
    """
    if rmse is None:
        return "N/A", "grey"
    
    # base unit 기준으로 정규화하여 판단
    base_unit = data.get_primary_axis_profile()["base_unit"]
    rmse_pg = rmse if unit_choice == base_unit else convert_primary_to_base(rmse, source_unit=unit_choice)
    
    thresholds = data.get_primary_axis_profile()
    excellent = thresholds.get("rmse_excellent", 20.0)
    good = thresholds.get("rmse_good", 50.0)
    if rmse_pg < excellent:
        return t("rel_exc"), "green"
    elif rmse_pg < good:
        return t("rel_good"), "orange"
    else:
        return t("rel_poor"), "red"


def build_calibration_error_report(calibration_result, unit_choice=None):
    """
    auto_calibrate_from_lab_data() 결과를 UI/로그용 리포트로 정리.
    반환:
    {
      "summary": {...},
      "per_route": [...],
      "markdown": "..."
    }
    """
    if not isinstance(calibration_result, dict):
        return {
            "summary": {"valid": False},
            "per_route": [],
            "markdown": "Calibration report unavailable.",
        }

    analyte = data.get_primary_axis_profile()
    unit = unit_choice or analyte.get("base_unit", "pg/mL")
    rmse_before = calibration_result.get("rmse_before")
    rmse_after = calibration_result.get("rmse_after")
    improvement = calibration_result.get("rmse_improvement")
    improvement_pct = calibration_result.get("rmse_improvement_pct")

    rel_before, color_before = get_reliability_info(rmse_before, unit_choice=unit)
    rel_after, color_after = get_reliability_info(rmse_after, unit_choice=unit)

    per_route = []
    raw_per_route = calibration_result.get("per_route", {})
    if isinstance(raw_per_route, dict):
        for route, vals in raw_per_route.items():
            if not isinstance(vals, dict):
                continue
            per_route.append({
                "route": route,
                "old_factor": float(vals.get("old_factor", 1.0)),
                "new_factor": float(vals.get("new_factor", 1.0)),
                "delta": float(vals.get("delta", 0.0)),
                "labs": int(vals.get("labs", 0)),
            })

    per_route.sort(key=lambda x: x["route"])
    direction = "improved" if (improvement is not None and improvement > 0) else "changed"
    pct_txt = f" ({improvement_pct:+.1f}%)" if improvement_pct is not None else ""
    rmse_line = "N/A"
    if rmse_before is not None and rmse_after is not None:
        rmse_line = f"{rmse_before:.2f} -> {rmse_after:.2f} {unit} ({direction} {improvement:+.2f}{pct_txt})"

    md_lines = [
        "### Calibration Error Report",
        f"- Iterations: {int(calibration_result.get('iterations', 0))} (converged: {bool(calibration_result.get('converged', False))})",
        f"- RMSE: {rmse_line}",
        f"- Reliability: :{color_before}[{rel_before}] -> :{color_after}[{rel_after}]",
    ]
    if per_route:
        md_lines.append("- Route factors:")
        for r in per_route:
            md_lines.append(
                f"  - {r['route']}: {r['old_factor']:.3f} -> {r['new_factor']:.3f} "
                f"(Δ {r['delta']:+.3f}, labs={r['labs']})"
            )

    return {
        "summary": {
            "valid": True,
            "iterations": int(calibration_result.get("iterations", 0)),
            "converged": bool(calibration_result.get("converged", False)),
            "rmse_before": rmse_before,
            "rmse_after": rmse_after,
            "rmse_improvement": improvement,
            "rmse_improvement_pct": improvement_pct,
            "reliability_before": rel_before,
            "reliability_after": rel_after,
        },
        "per_route": per_route,
        "markdown": "\n".join(md_lines),
    }

# -----------------------------------------------------------------------------
# 3. UI Formatting Helpers
# -----------------------------------------------------------------------------

def get_risk_badge(risk_level):
    """
    위험도에 따른 색상 마크다운 배지 반환
    Streamlit에서 st.markdown(..., unsafe_allow_html=True)로 사용
    """
    colors = {
        "LOW": "green",
        "MEDIUM": "orange",
        "HIGH": "red",
        "CRITICAL": "#8B0000" # Dark Red
    }
    color = colors.get(risk_level, "grey")
    labels = {
        "LOW": t("risk_low"),
        "MEDIUM": t("risk_mod"),
        "HIGH": t("risk_high"),
        "CRITICAL": t("risk_vhigh"),
    }
    label = labels.get(risk_level, risk_level)
    return f":{color}[**{label}**]"

def format_duration(days):
    """일수를 사람이 읽기 편한 문자열로 변환"""
    if days >= 30:
        months = days / 30
        return t("fmt_months").format(months=months, days=int(days))
    elif days >= 7:
        weeks = days / 7
        return t("fmt_weeks").format(weeks=weeks, days=int(days))
    else:
        return t("fmt_days").format(days=int(days))

# -----------------------------------------------------------------------------
# 4. Date Helpers
# -----------------------------------------------------------------------------

def get_next_injection_date(start_date_str, interval_days):
    """
    마지막 투여일로부터 다음 투여 예정일 계산
    """
    try:
        start = datetime.datetime.strptime(start_date_str, "%Y-%m-%d")
        next_date = start + datetime.timedelta(days=interval_days)
        return next_date.strftime("%Y-%m-%d")
    except (TypeError, ValueError):
        return "-"

# -----------------------------------------------------------------------------
# 5. Tanner stage 계산
# -----------------------------------------------------------------------------
def predict_feminization_stage(total_hrt_months, avg_e2):
    """
    전체 치료 기간과 현재 평균 농도를 기반으로 Tanner Stage를 예측합니다.
    """
    # 1. 농도에 따른 효율성 계수 (Quality Factor)
    # WPATH 기준 100pg/mL 이상일 때 최적의 효율을 보인다고 가정
    if avg_e2 < 50:
        efficiency = 0.5  # 농도가 너무 낮으면 변화 속도를 절반으로 계산
    elif avg_e2 < 100:
        efficiency = 0.8
    else:
        efficiency = 1.0  # 적정 농도 이상
    
    # 2. 보정된 유효 개월 수 계산
    effective_months = total_hrt_months * efficiency
    
    # 3. 타임라인 데이터(data.py)와 매칭
    if effective_months < 3:
        return t("ts_1_label"), t("ts_1_desc")
    elif effective_months < 6:
        return t("ts_2_label"), t("ts_2_desc")
    elif effective_months < 12:
        return t("ts_3_label"), t("ts_3_desc")
    elif effective_months < 24:
        return t("ts_4_label"), t("ts_4_desc")
    else:
        return t("ts_5_label"), t("ts_5_desc")


def predict_masculinization_stage(total_hrt_months, avg_t):
    """
    전체 치료 기간과 평균 Testosterone 농도를 기반으로 간단한 진행 단계를 예측합니다.
    """
    if avg_t < 250:
        efficiency = 0.5
    elif avg_t < 400:
        efficiency = 0.8
    else:
        efficiency = 1.0

    effective_months = total_hrt_months * efficiency

    if effective_months < 2:
        return t("ms_1_label"), t("ms_1_desc")
    elif effective_months < 6:
        return t("ms_2_label"), t("ms_2_desc")
    elif effective_months < 12:
        return t("ms_3_label"), t("ms_3_desc")
    elif effective_months < 24:
        return t("ms_4_label"), t("ms_4_desc")
    else:
        return t("ms_5_label"), t("ms_5_desc")


def predict_transition_stage(total_hrt_months, avg_primary):
    """
    활성 치료 모델에 맞는 진행 단계를 반환합니다.
    """
    if data.get_active_therapy_model() == "transmasculine":
        return predict_masculinization_stage(total_hrt_months, avg_primary)
    return predict_feminization_stage(total_hrt_months, avg_primary)


# -----------------------------------------------------------------------------
# 6. Missed Dose Action Guide (50% Rule)
# -----------------------------------------------------------------------------
def calculate_missed_dose_action(last_dose_dt, interval_days, current_dt=None):
    """
    복약 잊음(Missed Dose) 시 행동 가이드 계산 (50% Rule)
    :param last_dose_dt: 마지막으로 약을 먹은/맞은 시간 (datetime)
    :param interval_days: 투여 간격 (일 단위, float)
    :param current_dt: 현재 시간 (None일 경우 현재 시각)
    :return: (권장 행동 문자열, 상세 설명, 다음 예정일)
    """
    if current_dt is None:
        current_dt = datetime.now()

    # 1. 원래 예정되었던 다음 투여 시간 계산
    # (주의: timedelta는 float 일수를 정확히 처리하기 위해 시간 단위로 변환하여 더함)
    next_scheduled_dt = last_dose_dt + timedelta(hours=interval_days * 24)
    
    # 2. 다음 예정일까지 남은 시간
    time_remaining = next_scheduled_dt - current_dt
    
    # 3. 전체 투여 간격 (timedelta)
    total_interval_delta = timedelta(hours=interval_days * 24)
    
    # 4. 판단 로직: 남은 시간이 전체 간격의 50% 미만이면 Skip
    # (이미 다음 약 먹을 때가 다 되었다는 뜻)
    threshold = total_interval_delta / 2
    
    action_type = ""
    msg = ""
    
    # 이미 예정 시간을 넘긴 경우 (Missed completely and overdue)
    if time_remaining.total_seconds() < 0:
         # 이 경우는 보통 즉시 복용하고 스케줄을 미루는 것이 일반적이나, 안전을 위해 '즉시 복용' 안내
         action_type = "TAKE_NOW"
         msg = t("missed_overdue_msg")
         
    elif time_remaining < threshold:
        # 너무 가까움 -> 건너뛰기
        action_type = "SKIP"
        hours_left = time_remaining.total_seconds() / 3600
        msg = t("missed_skip_msg").format(hours_left=hours_left)
        
    else:
        # 아직 여유 있음 -> 즉시 복용
        action_type = "TAKE_NOW"
        msg = t("missed_take_msg")

    return action_type, msg, next_scheduled_dt
