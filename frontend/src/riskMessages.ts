/**
 * Risk message catalogue.
 *
 * The backend safety engine returns stable codes plus parameters; this module
 * turns them into text. Wording is carried over from the legacy Streamlit
 * build's i18n.json so the clinical phrasing stays identical.
 */

import type { Language } from "./i18n";
import type { RiskItem } from "./types/api";

type MessageTable = Record<string, Record<Language, string>>;

const REASON_MESSAGES: MessageTable = {
  reason_low_trough_t: { KO: "최저 농도가 치료 목표 미만", EN: "Trough level below target range" },
  reason_high_slope: { KO: "농도 변화가 매우 급격함", EN: "Rapid concentration change" },
};

const RISK_MESSAGES: MessageTable = {
  risk_t_peak_high: { KO: "**[경고] 고농도 테스토스테론 피크:** 최고 농도가 {limit} {unit}를 초과했습니다. 여드름, 기분 변화, 심혈관 위험이 커질 수 있습니다.", EN: "**[WARNING] High Testosterone Peak:** Peak exceeds {limit} {unit}. Acne, mood instability, and cardiovascular risk may rise." },
  risk_t_polycythemia: { KO: "**[주의] 적혈구 증가 위험:** 평균 테스토스테론이 높아 헤마토크릿 상승 위험이 있습니다. 4-8주 내 CBC 재검, 용량 감량/간격 단축을 우선 검토하고 고위험 시 일시중단·사혈 가능성을 의료진과 상의하세요.", EN: "**[CAUTION] Polycythemia Risk:** High average testosterone may increase hematocrit. Recheck CBC in 4-8 weeks, consider dose reduction/shorter intervals, and discuss temporary hold/phlebotomy for high-risk cases." },
  risk_t_cardiometabolic: { KO: "**[주의] 심혈관·대사 위험:** 흡연 또는 연령 요인과 고농도 테스토스테론이 겹치면 심혈관계 부담이 증가할 수 있습니다. 혈압·체중·지질을 1-3개월 간격으로 추적하고 과다 노출 시 감량 또는 제형 변경을 검토하세요.", EN: "**[CAUTION] Cardio-metabolic Risk:** Smoking/age factors with high testosterone may increase cardiovascular burden. Track BP/weight/lipids every 1-3 months and consider dose/formulation adjustments if trends worsen." },
  risk_t_vte_history: { KO: "**[주의] 혈전 과거력 주의:** 고농도 테스토스테론 노출 시 혈전 관련 위험을 더 보수적으로 관리해야 합니다.", EN: "**[CAUTION] Prior VTE History:** High testosterone exposure should be managed more conservatively." },
  risk_mood_swing: { KO: "**[주의] 감정 변화 가능성:** {reasons}으로 인해 우울감, 무기력증, 극심한 기분 기복이 발생할 수 있습니다. 투여 간격을 좁히거나 제형 변경을 고려해 보세요.", EN: "**[CAUTION] Potential Mood Swings (PMS-like):** Due to {reasons}, you may experience depression, lethargy, or severe mood instability. Consider shortening intervals or changing formulation." },
  risk_hct_direct_critical: { KO: "**[경고] Hct/Hb 고위험:** {summary} · 감량/일시중단/사혈 필요성에 대해 의료진과 즉시 상의하세요.", EN: "**[WARNING] Hct/Hb high risk:** {summary} · discuss dose reduction/temporary hold/phlebotomy with your clinician." },
  risk_hct_direct_high: { KO: "**[주의] Hct/Hb 위험 신호:** {summary}", EN: "**[CAUTION] Hct/Hb warning signal:** {summary}" },
  risk_hct_injection_hint: { KO: "**[힌트] 주사 변동성 관리:** 피크-트로프 변동을 줄이면 Hct 상승 위험 관리에 도움이 될 수 있습니다.", EN: "**[Hint] Injection variability management:** Reducing peak-trough swings may help manage Hct risk." },
  risk_t_sleep_apnea: { KO: "**[주의] 수면무호흡 위험:** BMI 상승과 고농도 노출이 겹치면 코골이/주간졸림이 악화될 수 있습니다. 수면 증상 스크리닝 후 필요 시 수면검사 의뢰, 용량 감량 또는 주사 간격 조정을 고려하세요.", EN: "**[CAUTION] Sleep Apnea Risk:** Higher BMI plus high exposure can worsen snoring/daytime sleepiness. Screen symptoms, consider sleep study referral, and adjust dose/intervals as needed." },
  risk_t_bp_weight_lipid: { KO: "**[관리] 혈압·체중·지질 추적:** 4-12주 간격으로 혈압/체중/지질 재평가를 권장합니다. 상승 추세면 용량 감량, 투여 간격 단축, 경피 제형 전환을 검토하세요.", EN: "**[Management] BP/Weight/Lipid Follow-up:** Recheck every 4-12 weeks. If trends rise, consider dose reduction, shorter intervals, or switching to transdermal therapy." },
  risk_t_acne_management: { KO: "**[관리] 여드름/피지 증가:** 피크가 높을수록 악화될 수 있습니다. 4-8주 내 재평가하고 용량 분할·간격 단축 또는 제형 변경을 고려하세요.", EN: "**[Management] Acne/Seborrhea:** High peaks can worsen skin symptoms. Reassess in 4-8 weeks and consider dose splitting, shorter intervals, or formulation change." },
  risk_t_gel_secondary_exposure: { KO: "**[안내] 젤 2차 노출 예방:** 도포 후 건조, 손 씻기, 도포 부위 접촉 회피(아이/파트너)를 지키세요.", EN: "**[Info] Prevent gel secondary exposure:** Ensure drying, hand washing, and avoidance of application-site skin contact (children/partners)." },
  risk_repro_not_contraception: { KO: "**[중요] 피임 아님:** 테스토스테론 치료 중에도 임신이 가능합니다. 임신 가능성이 있으면 별도 피임 계획이 필요합니다.", EN: "**[IMPORTANT] Not contraception:** Pregnancy can still occur on testosterone therapy. If pregnancy is possible, a separate contraception plan is needed." },
  risk_repro_bleeding_persist: { KO: "**[주의] 출혈 지속:** 치료 약 {months}개월 후에도 출혈/월경이 지속됩니다. 4-8주 내 재검 및 용량·간격·제형 조정을 검토하세요.", EN: "**[CAUTION] Persistent bleeding:** Bleeding/period continues after about {months} months on therapy. Recheck in 4-8 weeks and review dose/interval/formulation." },
  risk_repro_bleeding_early: { KO: "**[안내] 초기 출혈 변동:** 치료 {months}개월 시점의 출혈은 초기 적응기에 나타날 수 있습니다. 추적 기록과 재평가를 권장합니다.", EN: "**[Info] Early bleeding variability:** Bleeding at {months} months can occur during early adjustment. Continue tracking and reassess." },
  liver_risk: { KO: "**[주의] 간 수치 상승:** 현재 AST({ast}) 또는 ALT({alt})가 정상 범위를 초과했습니다. 간 기능 저하 시에는 간 대사를 거치지 않는 **경피제(패치, 젤)**나 **주사제**로 전환하는 것이 간 건강 보호에 도움이 됩니다.", EN: "**[Caution] Elevated Liver Enzymes:** Current AST({ast}) or ALT({alt}) exceed normal range. Consider switching to **Transdermal** or **Injections** to bypass liver metabolism." },
  monotherapy_t_in_range: { KO: "✅ **유지 목표 범위:** 평균 테스토스테론이 목표 범위 안에 있습니다.", EN: "✅ **On-Target Maintenance:** Average testosterone is within the target range." },
  monotherapy_t_low: { KO: "⚠️ **저농도 테스토스테론:** 평균 농도가 목표보다 낮습니다. 용량/주기 조정이 필요할 수 있습니다.", EN: "⚠️ **Low Testosterone Exposure:** Average level is below target. Dose/interval adjustment may be needed." },
  monotherapy_t_high: { KO: "⚠️ **고농도 테스토스테론:** 평균 농도가 목표보다 높습니다. 과다 노출 위험을 재평가하세요.", EN: "⚠️ **High Testosterone Exposure:** Average level is above target. Reassess overexposure risk." },
  interaction_cyp3a4_inhibitor: { KO: "**[주의] 상호작용 ({med}):** {desc} — {drugs} 복용과 겹칩니다.", EN: "**[CAUTION] Interaction ({med}):** {desc} — overlaps with {drugs}." },
  interaction_cyp3a4_inducer: { KO: "**[주의] 상호작용 ({med}):** {desc} — {drugs} 효과가 약해질 수 있습니다.", EN: "**[CAUTION] Interaction ({med}):** {desc} — may weaken the effect of {drugs}." },
};

const BONE_RISK: Record<Language, string> = {
  KO: "🦴 **골건강 위험:** 최저 테스토스테론이 너무 낮습니다. 장기간 지속 시 골밀도 저하 위험이 있습니다.",
  EN: "🦴 **Bone Health Risk:** Trough testosterone is too low. Long-term deficiency may reduce bone density.",
};

/** Replace {placeholders}; a `reasons` list is expanded through REASON_MESSAGES. */
function interpolate(template: string, params: Record<string, string | number>, language: Language) {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = params[key];
    if (value === undefined) {
      return "";
    }
    if (key === "reasons") {
      return String(value)
        .split(",")
        .filter(Boolean)
        .map((code) => REASON_MESSAGES[code]?.[language] ?? code)
        .join(", ");
    }
    return String(value);
  });
}

/** Strip the legacy markdown bold markers into plain text. */
export function riskMessage(item: RiskItem, language: Language): string {
  const template = RISK_MESSAGES[item.code]?.[language];
  if (!template) {
    return item.code;
  }
  return interpolate(template, item.params ?? {}, language).replace(/\*\*/g, "");
}

export function rangeStatusMessage(code: string, language: Language): string {
  return (RISK_MESSAGES[code]?.[language] ?? code).replace(/\*\*/g, "");
}

export function boneRiskMessage(language: Language): string {
  return BONE_RISK[language].replace(/\*\*/g, "");
}
