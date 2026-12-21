import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { simulate } from "../api/client";
import { useI18n, type Language } from "../i18n";
import { useProjectStore } from "../store/projectStore";
import type { SimulationResponse } from "../types/api";

type SurgeryRisk = "LOW" | "MEDIUM" | "HIGH";

type SurgeryType = {
  id: string;
  risk: SurgeryRisk;
  cessationWeeks: string;
  cessationMaxWeeks: number;
  minHrtMonths: number;
  desc: Record<Language, string>;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const SAFE_THRESHOLD_DEFAULT = 700;

const SURGERY_TYPES: SurgeryType[] = [
  {
    id: "top",
    risk: "MEDIUM",
    cessationWeeks: "0-1",
    cessationMaxWeeks: 1,
    minHrtMonths: 6,
    desc: {
      KO: "흉부 남성화 수술은 비교적 수술 시간이 짧고 조기 보행이 가능해 중등도 위험군으로 분류합니다. WPATH SOC 8 기준상 최소 6개월 HRT 기간을 함께 확인합니다.",
      EN: "Top surgery is generally shorter with early ambulation, so it is treated as medium risk. Also checks the WPATH SOC 8 minimum 6-month HRT duration.",
    },
  },
  {
    id: "hysterectomy",
    risk: "MEDIUM",
    cessationWeeks: "1-2",
    cessationMaxWeeks: 2,
    minHrtMonths: 6,
    desc: {
      KO: "복강경 또는 개복 접근에 따라 위험도가 달라지며, 일반적으로 중등도 위험군으로 관리합니다.",
      EN: "Risk varies by laparoscopic or open approach; generally managed as medium risk.",
    },
  },
  {
    id: "phalloplasty",
    risk: "HIGH",
    cessationWeeks: "2-4",
    cessationMaxWeeks: 4,
    minHrtMonths: 12,
    desc: {
      KO: "장시간 수술과 재건 범위로 인해 고위험군으로 분류하며, 더 보수적인 중단·재개 계획이 필요할 수 있습니다.",
      EN: "Long operative time and reconstruction scope make this high risk; a more conservative stop and resume plan may be needed.",
    },
  },
  {
    id: "otherGeneral",
    risk: "MEDIUM",
    cessationWeeks: "2",
    cessationMaxWeeks: 2,
    minHrtMonths: 0,
    desc: {
      KO: "기타 전신마취 수술은 기본 2주 중단 권고를 기준으로 개인 VTE 위험을 더해 해석합니다.",
      EN: "Other general-anesthesia procedures use a baseline 2-week pause plus individualized VTE risk.",
    },
  },
];

function toDateInputValue(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function fromDateInputValue(value: string | null | undefined, fallback: Date) {
  if (!value) {
    return fallback;
  }
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * MS_PER_DAY);
}

function daysBetween(start: Date, end: Date) {
  return Math.round((end.getTime() - start.getTime()) / MS_PER_DAY);
}

function riskLabel(copy: ReturnType<typeof useI18n>["copy"], score: number) {
  if (score <= 2) {
    return { label: copy.surgery.low, level: "low" };
  }
  if (score <= 4) {
    return { label: copy.surgery.moderate, level: "moderate" };
  }
  if (score <= 6) {
    return { label: copy.surgery.high, level: "high" };
  }
  return { label: copy.surgery.veryHigh, level: "very-high" };
}

/**
 * Rough masculinization stage, carried over from the legacy build: months on
 * therapy are discounted when average testosterone sits below target, since
 * sub-target exposure slows change.
 */
function predictStage(language: Language, months: number, averageT: number | null) {
  const average = averageT ?? 0;
  const efficiency = average < 250 ? 0.5 : average < 400 ? 0.8 : 1.0;
  const effectiveMonths = months * efficiency;

  const koStages = [
    ["초기 적응기", "호르몬 적응이 시작되는 단계입니다. 에너지/기분 변화가 먼저 나타날 수 있습니다."],
    ["초기 변화기", "피부 유분, 목소리 변화 전조, 체모 변화가 서서히 시작될 수 있습니다."],
    ["진행기", "목소리 저하, 체성분 변화, 체모 증가가 더 뚜렷해지는 구간입니다."],
    ["안정화기", "변화 속도는 완만해지고 유지 관리 중심으로 전환됩니다."],
    ["장기 유지기", "장기 목표 유지 단계입니다. 정기 모니터링과 용량 미세조정이 중요합니다."],
  ];
  const enStages = [
    ["Early Adaptation", "Hormonal adaptation begins; energy and mood changes may appear first."],
    ["Early Changes", "Oiliness, early voice changes, and body-hair changes may start gradually."],
    ["Active Progress", "Voice deepening, body-composition shift, and hair growth become more noticeable."],
    ["Stabilization", "Rate of change slows and management shifts toward maintenance."],
    ["Long-term Maintenance", "Long-term target maintenance stage; regular monitoring and dose fine-tuning matter."],
  ];
  const stages = language === "KO" ? koStages : enStages;

  let selected = stages[0];
  if (effectiveMonths >= 24) {
    selected = stages[4];
  } else if (effectiveMonths >= 12) {
    selected = stages[3];
  } else if (effectiveMonths >= 6) {
    selected = stages[2];
  } else if (effectiveMonths >= 2) {
    selected = stages[1];
  }

  if (efficiency < 1.0) {
    return {
      stage: selected[0],
      desc:
        language === "KO"
          ? `${selected[1]} 다만 평균 T가 목표보다 낮게 예측되어 검사값과 보정 상태를 함께 보세요.`
          : `${selected[1]} Predicted average T is below target, so review labs and calibration together.`,
    };
  }
  return { stage: selected[0], desc: selected[1] };
}

export function SurgeryPage() {
  const { copy, language } = useI18n();
  const apiBaseUrl = useProjectStore((state) => state.apiBaseUrl);
  const profile = useProjectStore((state) => state.profile);
  const regimens = useProjectStore((state) => state.regimens);
  const calibrationFactors = useProjectStore((state) => state.calibrationFactors);
  const safetyChecklist = useProjectStore((state) => state.safetyChecklist);
  const latestSimulation = useProjectStore((state) => state.latestSimulation);
  const surgeryPlan = useProjectStore((state) => state.surgeryPlan);
  const setSurgeryField = useProjectStore((state) => state.setSurgeryField);
  const [surgerySimulation, setSurgerySimulation] = useState<SimulationResponse | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const today = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return now;
  }, []);
  const surgeryType = SURGERY_TYPES.find((item) => item.id === surgeryPlan.selected_surgery_type) ?? SURGERY_TYPES[0];
  const surgeryDate = fromDateInputValue(
    surgeryPlan.surgery_date,
    addDays(today, Number(surgeryPlan.surgery_day ?? 44)),
  );
  const stopDate = fromDateInputValue(surgeryPlan.stop_date, addDays(today, Number(surgeryPlan.stop_day ?? 30)));
  const resumeDate = fromDateInputValue(surgeryPlan.resume_date, addDays(today, Number(surgeryPlan.resume_day ?? 50)));
  const surgeryDay = daysBetween(today, surgeryDate);
  const stopDay = daysBetween(today, stopDate);
  const resumeDay = daysBetween(today, resumeDate);
  const threshold = Number(surgeryPlan.safe_threshold_ng_dl ?? SAFE_THRESHOLD_DEFAULT);
  const graphDays = Math.max(30, Number(surgeryPlan.graph_days ?? Math.max(resumeDay + 30, 90)));
  const bmi = profile.height_cm > 0 ? profile.weight_kg / ((profile.height_cm / 100) ** 2) : 0;
  const hasOralTestosterone = regimens.some((regimen) => regimen.route === "Oral");

  const vte = useMemo(() => {
    let score = 0;
    if (bmi >= 30) {
      score += 2;
    } else if (bmi >= 25) {
      score += 1;
    }
    if (safetyChecklist.is_smoker) {
      score += 2;
    }
    if (profile.age >= 60) {
      score += 2;
    } else if (profile.age >= 40) {
      score += 1;
    }
    if (safetyChecklist.history_vte) {
      score += 3;
    }
    score += { HIGH: 3, MEDIUM: 2, LOW: 1 }[surgeryType.risk];
    if (hasOralTestosterone) {
      score += 1;
    }
    return { score, ...riskLabel(copy, score) };
  }, [bmi, copy, hasOralTestosterone, profile.age, safetyChecklist.history_vte, safetyChecklist.is_smoker, surgeryType.risk]);

  const recommendation = useMemo(() => {
    const highRiskExtensionDays = vte.score >= 5 ? 7 : 0;
    const stopLeadDays = surgeryType.cessationMaxWeeks * 7 + highRiskExtensionDays;
    const baseResumeDays = surgeryPlan.anesthesia_type === "local" ? 7 : 14;
    const resumeLeadDays = baseResumeDays + highRiskExtensionDays;
    const recommendedStop = addDays(surgeryDate, -stopLeadDays);
    const boundedStop = recommendedStop < today ? today : recommendedStop;
    const recommendedResume = addDays(surgeryDate, resumeLeadDays);
    return {
      stopDate: toDateInputValue(boundedStop),
      resumeDate: toDateInputValue(recommendedResume),
      stopDay: daysBetween(today, boundedStop),
      resumeDay: daysBetween(today, recommendedResume),
    };
  }, [surgeryDate, surgeryPlan.anesthesia_type, surgeryType.cessationMaxWeeks, today, vte.score]);

  useEffect(() => {
    if (!surgeryPlan.auto_recommend) {
      return;
    }
    if (surgeryPlan.stop_date !== recommendation.stopDate) {
      setSurgeryField("stop_date", recommendation.stopDate);
      setSurgeryField("stop_day", recommendation.stopDay);
    }
    if (surgeryPlan.resume_date !== recommendation.resumeDate) {
      setSurgeryField("resume_date", recommendation.resumeDate);
      setSurgeryField("resume_day", recommendation.resumeDay);
    }
  }, [
    recommendation.resumeDate,
    recommendation.resumeDay,
    recommendation.stopDate,
    recommendation.stopDay,
    setSurgeryField,
    surgeryPlan.auto_recommend,
    surgeryPlan.resume_date,
    surgeryPlan.stop_date,
  ]);

  const hrtMonthsAtSurgery = useMemo(() => {
    const firstHrtDate = fromDateInputValue(profile.first_hrt_date, today);
    return Math.max(0, daysBetween(firstHrtDate, surgeryDate) / 30.44);
  }, [profile.first_hrt_date, surgeryDate, today]);

  const stage = predictStage(language, Math.max(0, daysBetween(fromDateInputValue(profile.first_hrt_date, today), today) / 30.44), latestSimulation?.summary.average ?? null);

  const riskFactors = [
    bmi >= 25 ? `BMI ${bmi.toFixed(1)}` : null,
    safetyChecklist.is_smoker ? copy.safety.checks.smoker : null,
    safetyChecklist.history_vte ? copy.safety.checks.vte : null,
    hasOralTestosterone ? (language === "KO" ? "경구 테스토스테론" : "Oral testosterone") : null,
  ].filter(Boolean);

  const chartData = useMemo(() => {
    if (!surgerySimulation) {
      return [];
    }
    return surgerySimulation.t_days.map((day, index) => ({
      day: Number(day.toFixed(2)),
      concentration: Number(surgerySimulation.concentration_ng_dl[index].toFixed(2)),
    }));
  }, [surgerySimulation]);

  const safePoint = useMemo(() => {
    if (!surgerySimulation) {
      return null;
    }
    const foundIndex = surgerySimulation.t_days.findIndex(
      (day, index) => day >= stopDay && surgerySimulation.concentration_ng_dl[index] <= threshold,
    );
    if (foundIndex < 0) {
      return null;
    }
    const day = surgerySimulation.t_days[foundIndex];
    return {
      day,
      date: toDateInputValue(addDays(today, day)),
      waitDays: Math.max(0, day - stopDay),
      beforeSurgery: day <= surgeryDay,
    };
  }, [stopDay, surgeryDay, surgerySimulation, threshold, today]);

  const predictedAtSurgery = useMemo(() => {
    if (!surgerySimulation) {
      return null;
    }
    const closestIndex = surgerySimulation.t_days.reduce((bestIndex, day, index) => {
      const bestDistance = Math.abs(surgerySimulation.t_days[bestIndex] - surgeryDay);
      const distance = Math.abs(day - surgeryDay);
      return distance < bestDistance ? index : bestIndex;
    }, 0);
    return surgerySimulation.concentration_ng_dl[closestIndex] ?? null;
  }, [surgeryDay, surgerySimulation]);

  const handleDateChange = (field: "stop" | "surgery" | "resume", value: string) => {
    const date = fromDateInputValue(value, today);
    if (field === "stop") {
      setSurgeryField("stop_date", value);
      setSurgeryField("stop_day", daysBetween(today, date));
    } else if (field === "surgery") {
      setSurgeryField("surgery_date", value);
      setSurgeryField("surgery_day", daysBetween(today, date));
    } else {
      setSurgeryField("resume_date", value);
      setSurgeryField("resume_day", daysBetween(today, date));
    }
  };

  const applyRecommendation = () => {
    setSurgeryField("stop_date", recommendation.stopDate);
    setSurgeryField("stop_day", recommendation.stopDay);
    setSurgeryField("resume_date", recommendation.resumeDate);
    setSurgeryField("resume_day", recommendation.resumeDay);
  };

  const handlePreview = async () => {
    setError(null);
    setIsPreviewing(true);
    try {
      const days = Math.max(graphDays, resumeDay + 30, surgeryDay + 10, 30);
      const response = await simulate(
        {
          profile,
          regimens,
          days,
          resolution: 24,
          calibration_factors: calibrationFactors,
          stop_day: surgeryPlan.enabled ? stopDay : null,
          resume_day: surgeryPlan.enabled ? resumeDay : null,
          unit: "ng/dL",
        },
        apiBaseUrl,
      );
      setSurgerySimulation(response);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Preview failed");
    } finally {
      setIsPreviewing(false);
    }
  };

  return (
    <section className="grid two-up">
      <article className="panel panel--wide">
        <div className="panel__row">
          <div>
            <p className="eyebrow">{copy.surgery.plan}</p>
            <h2>{copy.surgery.plan}</h2>
            <p>{copy.surgery.intro}</p>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={surgeryPlan.enabled}
              onChange={(event) => setSurgeryField("enabled", event.target.checked)}
            />
            {copy.surgery.enable}
          </label>
        </div>
      </article>

      <article className="panel">
        <p className="eyebrow">{copy.surgery.masculinization}</p>
        <h2>{copy.surgery.currentStage}: {stage.stage}</h2>
        <p>{stage.desc}</p>
        <div className="metric-grid metric-grid--compact">
          <div className="metric-card">
            <span>{copy.surgery.months}</span>
            <strong>{hrtMonthsAtSurgery.toFixed(1)}</strong>
          </div>
          <div className="metric-card">
            <span>{copy.simulator.average}</span>
            <strong>{latestSimulation ? latestSimulation.summary.average.toFixed(1) : "N/A"}</strong>
          </div>
        </div>
      </article>

      <article className="panel">
        <p className="eyebrow">{copy.surgery.surgeryType}</p>
        <div className="form-grid">
          <label>
            {copy.surgery.surgeryType}
            <select
              value={surgeryType.id}
              onChange={(event) => setSurgeryField("selected_surgery_type", event.target.value)}
            >
              {SURGERY_TYPES.map((item) => (
                <option key={item.id} value={item.id}>
                  {copy.surgery.surgeryTypes[item.id as keyof typeof copy.surgery.surgeryTypes]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {copy.surgery.anesthesiaType}
            <select
              value={surgeryPlan.anesthesia_type ?? "general"}
              onChange={(event) => setSurgeryField("anesthesia_type", event.target.value)}
            >
              <option value="general">{copy.surgery.generalAnesthesia}</option>
              <option value="local">{copy.surgery.localAnesthesia}</option>
            </select>
          </label>
        </div>
        <div className="callout">
          <strong>{copy.surgery.recommendedCessation}: {surgeryType.cessationWeeks} {language === "KO" ? "주" : "weeks"}</strong>
          <p>{surgeryType.desc[language]}</p>
          <span className={`risk-badge risk-badge--${surgeryType.risk.toLowerCase()}`}>
            {copy.surgery.riskLevel}: {surgeryType.risk}
          </span>
        </div>
        {surgeryType.minHrtMonths > 0 ? (
          <div className={`alert-card alert-card--${hrtMonthsAtSurgery >= surgeryType.minHrtMonths ? "info" : "medium"}`}>
            <strong>{copy.surgery.wpath}</strong>
            <p>
              {hrtMonthsAtSurgery >= surgeryType.minHrtMonths ? copy.surgery.wpathPass : copy.surgery.wpathFail}
              {" "}
              ({hrtMonthsAtSurgery.toFixed(1)} / {surgeryType.minHrtMonths} {copy.surgery.months})
            </p>
          </div>
        ) : null}
      </article>

      <article className="panel">
        <p className="eyebrow">{copy.surgery.vteTitle}</p>
        <h2>{copy.surgery.vteScore}: {vte.score}</h2>
        <span className={`risk-badge risk-badge--${vte.level}`}>{copy.surgery.vteLevel}: {vte.label}</span>
        {riskFactors.length > 0 ? (
          <p>{copy.surgery.riskFactors}: {riskFactors.join(", ")}</p>
        ) : (
          <p>{copy.safety.noMajorBody}</p>
        )}
      </article>

      <article className="panel panel--wide">
        <div className="panel__row">
          <div>
            <p className="eyebrow">{copy.surgery.recommendedSchedule}</p>
            <h2>{copy.surgery.recommendedSchedule}</h2>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={Boolean(surgeryPlan.auto_recommend)}
              onChange={(event) => setSurgeryField("auto_recommend", event.target.checked)}
            />
            {copy.surgery.autoRecommend}
          </label>
        </div>
        <div className="form-grid">
          <label>
            {copy.surgery.stopDate}
            <input
              type="date"
              value={toDateInputValue(stopDate)}
              disabled={Boolean(surgeryPlan.auto_recommend)}
              onChange={(event) => handleDateChange("stop", event.target.value)}
            />
          </label>
          <label>
            {copy.surgery.surgeryDate}
            <input
              type="date"
              value={toDateInputValue(surgeryDate)}
              onChange={(event) => handleDateChange("surgery", event.target.value)}
            />
          </label>
          <label>
            {copy.surgery.resumeDate}
            <input
              type="date"
              value={toDateInputValue(resumeDate)}
              disabled={Boolean(surgeryPlan.auto_recommend)}
              onChange={(event) => handleDateChange("resume", event.target.value)}
            />
          </label>
          <label>
            {copy.surgery.graphDays}
            <input
              type="number"
              min={30}
              max={365}
              value={graphDays}
              onChange={(event) => setSurgeryField("graph_days", Number(event.target.value))}
            />
          </label>
          <label>
            {copy.surgery.threshold}
            <input
              type="number"
              min={1}
              max={500}
              value={threshold}
              onChange={(event) => setSurgeryField("safe_threshold_ng_dl", Number(event.target.value))}
            />
          </label>
        </div>
        <div className="button-row">
          <button className="button button--ghost" onClick={applyRecommendation}>
            {copy.surgery.applyRecommendation}
          </button>
          <button className="button" onClick={() => void handlePreview()} disabled={isPreviewing}>
            {isPreviewing ? copy.common.loading : copy.surgery.preview}
          </button>
        </div>
        <p className="muted">
          {copy.surgery.stopDay}: {stopDay} / {copy.surgery.surgeryDay}: {surgeryDay} / {copy.surgery.resumeDay}: {resumeDay}
        </p>
        {error ? <p className="error-text">{error}</p> : null}
      </article>

      <article className="panel">
        <p className="eyebrow">{copy.surgery.predicted}</p>
        <h2>{predictedAtSurgery !== null ? `${predictedAtSurgery.toFixed(1)} ng/dL` : copy.common.noPreview}</h2>
        <p>{copy.surgery.note}</p>
      </article>

      <article className="panel">
        <p className="eyebrow">{copy.surgery.safeAnalysis}</p>
        {surgeryPlan.enabled && safePoint ? (
          <div className={`alert-card alert-card--${safePoint.beforeSurgery ? "info" : "high"}`}>
            <strong>{safePoint.beforeSurgery ? copy.surgery.safeResult : copy.surgery.unsafeResult}</strong>
            <p>{copy.surgery.safeDate}: {safePoint.date}</p>
            <p>{copy.surgery.waitDays}: {safePoint.waitDays.toFixed(1)} {language === "KO" ? "일" : "days"}</p>
          </div>
        ) : (
          <div className="callout">
            <strong>{surgeryPlan.enabled ? copy.surgery.noSafeDate : copy.surgery.enableHint}</strong>
            <p>{copy.surgery.resumeGuide}</p>
          </div>
        )}
      </article>

      <article className="panel panel--wide">
        <div className="panel__row">
          <div>
            <p className="eyebrow">{copy.surgery.surgeryGraph}</p>
            <h2>{copy.surgery.surgeryGraph}</h2>
          </div>
          <p className="muted">{copy.surgery.threshold}: {threshold} ng/dL</p>
        </div>
        <div className="chart-card">
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
              <XAxis dataKey="day" stroke="#b8c0d8" />
              <YAxis stroke="#b8c0d8" />
              <Tooltip />
              <Legend />
              <ReferenceLine y={threshold} stroke="#ff6b6b" strokeDasharray="4 4" />
              <ReferenceLine x={stopDay} stroke="#ffbf69" strokeDasharray="4 4" label={copy.surgery.stopDay} />
              <ReferenceLine x={surgeryDay} stroke="#ff6b6b" strokeDasharray="4 4" label={copy.surgery.surgeryDay} />
              <ReferenceLine x={resumeDay} stroke="#74d3ae" strokeDasharray="4 4" label={copy.surgery.resumeDay} />
              <Line name="T ng/dL" type="monotone" dataKey="concentration" stroke="#4c9be8" dot={false} strokeWidth={2.5} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </article>
    </section>
  );
}
