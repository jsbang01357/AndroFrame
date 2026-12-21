import { useEffect, useMemo, useState } from "react";

import { analyzeSafety } from "../api/client";
import { useI18n } from "../i18n";
import { boneRiskMessage, rangeStatusMessage, riskMessage } from "../riskMessages";
import { useProjectStore } from "../store/projectStore";
import type { SafetyResponse } from "../types/api";

/** Why each monitoring item matters, keyed by the backend's monitoring labels. */
const MONITORING_REASON_KEY: Record<string, "testosterone" | "cbc" | "liver" | "lipid"> = {
  "Total Testosterone": "testosterone",
  "CBC/Hct": "cbc",
  "AST/ALT": "liver",
  "Lipid Profile": "lipid",
  "Blood Pressure": "lipid",
};

export function SafetyPage() {
  const { copy, language } = useI18n();
  const regimens = useProjectStore((state) => state.regimens);
  const profile = useProjectStore((state) => state.profile);
  const apiBaseUrl = useProjectStore((state) => state.apiBaseUrl);
  const latestSimulation = useProjectStore((state) => state.latestSimulation);
  const settings = useProjectStore((state) => state.settings);
  const checklist = useProjectStore((state) => state.safetyChecklist);
  const setSafetyField = useProjectStore((state) => state.setSafetyField);

  const [hct, setHct] = useState<string>("");
  const [hb, setHb] = useState<string>("");
  const [analysis, setAnalysis] = useState<SafetyResponse | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [missedDoseRegimenId, setMissedDoseRegimenId] = useState(regimens[0]?.id ?? "0");
  const [lastDoseDate, setLastDoseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lastDoseTime, setLastDoseTime] = useState("09:00");
  const [missedDoseResult, setMissedDoseResult] = useState<{ action: string; nextDue: string } | null>(null);

  const summary = latestSimulation?.summary ?? null;

  // Re-run the backend rule engine whenever an input that feeds it changes.
  useEffect(() => {
    if (!summary) {
      setAnalysis(null);
      return;
    }

    let cancelled = false;
    const parsedHct = hct.trim() === "" ? null : Number(hct);
    const parsedHb = hb.trim() === "" ? null : Number(hb);

    analyzeSafety(
      {
        profile,
        checklist,
        summary,
        unit: settings.default_unit,
        drug_names: regimens.map((regimen) => regimen.drug_name),
        routes: regimens.map((regimen) => regimen.route),
        hct: parsedHct !== null && Number.isFinite(parsedHct) ? parsedHct : null,
        hb: parsedHb !== null && Number.isFinite(parsedHb) ? parsedHb : null,
      },
      apiBaseUrl,
    )
      .then((result) => {
        if (!cancelled) {
          setAnalysis(result);
          setAnalysisError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setAnalysis(null);
          setAnalysisError(error instanceof Error ? error.message : String(error));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, checklist, hb, hct, profile, regimens, settings.default_unit, summary]);

  const monitoringRows = useMemo(() => {
    const items = analysis?.monitoring ?? [];
    return items.map((item) => ({
      item,
      reason: copy.safety.monitorReasons[MONITORING_REASON_KEY[item] ?? "testosterone"],
    }));
  }, [analysis?.monitoring, copy.safety.monitorReasons]);

  const hctLabel = (level: string) =>
    level === "CRITICAL" ? copy.safety.hctCritical : level === "HIGH" ? copy.safety.hctHigh : copy.safety.hctOk;

  const handleMissedDose = () => {
    const selectedRegimen =
      regimens.find((regimen, index) => (regimen.id ?? String(index)) === missedDoseRegimenId) ?? regimens[0];
    if (!selectedRegimen) {
      return;
    }
    const lastDoseAt = new Date(`${lastDoseDate}T${lastDoseTime || "09:00"}:00`);
    const now = new Date();
    const intervalMs = Math.max(selectedRegimen.interval_days, 1 / 24) * 24 * 60 * 60 * 1000;
    const nextDueAt = new Date(lastDoseAt.getTime() + intervalMs);
    const elapsed = now.getTime() - lastDoseAt.getTime();
    const action =
      elapsed < intervalMs * 0.75
        ? copy.safety.waitNext
        : elapsed < intervalMs * 1.5
          ? copy.safety.takeNow
          : copy.safety.skipDose;
    setMissedDoseResult({
      action,
      nextDue: nextDueAt.toLocaleString(language === "KO" ? "ko-KR" : "en-US"),
    });
  };

  return (
    <section className="grid two-up">
      <article className="panel panel--wide">
        <p className="eyebrow">{copy.safety.missedDose}</p>
        <h2>{copy.safety.missedDose}</h2>
        <p>{copy.safety.missedDoseCaption}</p>
        <div className="form-grid">
          <label>
            {copy.simulator.drug}
            <select value={missedDoseRegimenId} onChange={(event) => setMissedDoseRegimenId(event.target.value)}>
              {regimens.map((regimen, index) => (
                <option key={regimen.id ?? index} value={regimen.id ?? String(index)}>
                  {regimen.drug_name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {copy.safety.lastDoseDate}
            <input type="date" value={lastDoseDate} onChange={(event) => setLastDoseDate(event.target.value)} />
          </label>
          <label>
            {copy.safety.lastDoseTime}
            <input type="time" value={lastDoseTime} onChange={(event) => setLastDoseTime(event.target.value)} />
          </label>
        </div>
        <button className="button" onClick={handleMissedDose}>
          {copy.safety.calculateMissedDose}
        </button>
        {missedDoseResult ? (
          <div className="callout">
            <strong>{missedDoseResult.action}</strong>
            <p>
              {copy.safety.nextDue}: {missedDoseResult.nextDue}
            </p>
          </div>
        ) : null}
      </article>

      <article className="panel">
        <p className="eyebrow">{copy.safety.checklist}</p>
        <h2>{copy.safety.inputs}</h2>
        <div className="stack">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={checklist.is_smoker}
              onChange={(event) => setSafetyField("is_smoker", event.target.checked)}
            />
            {copy.safety.checks.smoker}
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={checklist.history_vte}
              onChange={(event) => setSafetyField("history_vte", event.target.checked)}
            />
            {copy.safety.checks.vte}
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={checklist.has_migraine}
              onChange={(event) => setSafetyField("has_migraine", event.target.checked)}
            />
            {copy.safety.checks.migraine}
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={checklist.has_uterus_ovaries}
              onChange={(event) => setSafetyField("has_uterus_ovaries", event.target.checked)}
            />
            {copy.safety.checks.uterusOvaries}
          </label>
          {checklist.has_uterus_ovaries ? (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={checklist.recent_bleeding}
                onChange={(event) => setSafetyField("recent_bleeding", event.target.checked)}
              />
              {copy.safety.checks.recentBleeding}
            </label>
          ) : null}
        </div>

        <div className="stack section-gap">
          <p className="muted">{copy.safety.labs}</p>
          <p className="muted">{copy.safety.labsCaption}</p>
          <div className="form-grid">
            <label>
              {copy.safety.hct}
              <input
                type="number"
                step="0.01"
                min="0"
                max="1"
                value={hct}
                onChange={(event) => setHct(event.target.value)}
              />
            </label>
            <label>
              {copy.safety.hb}
              <input type="number" step="0.1" min="0" value={hb} onChange={(event) => setHb(event.target.value)} />
            </label>
          </div>
        </div>

        <div className="stack section-gap">
          <p className="muted">{copy.safety.interactorTitle}</p>
          {copy.safety.interactors.map(([option, label]) => {
            const checked = checklist.selected_interactors.includes(option);
            return (
              <label key={option} className="checkbox-row">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) =>
                    setSafetyField(
                      "selected_interactors",
                      event.target.checked
                        ? [...checklist.selected_interactors, option]
                        : checklist.selected_interactors.filter((item) => item !== option),
                    )
                  }
                />
                {label}
              </label>
            );
          })}
        </div>
      </article>

      <article className="panel">
        <p className="eyebrow">{copy.safety.warnings}</p>
        <h2>{copy.safety.output}</h2>

        {analysisError ? (
          <div className="alert-card alert-card--high">
            <strong>API</strong>
            <p>{analysisError}</p>
          </div>
        ) : null}

        {!summary ? (
          <div className="callout">
            <strong>{copy.common.noPreview}</strong>
            <p>{copy.safety.noMajorBody}</p>
          </div>
        ) : null}

        {analysis?.range_status ? (
          <div className="callout">
            <strong>{copy.safety.rangeTitle}</strong>
            <p>{rangeStatusMessage(analysis.range_status.code, language)}</p>
          </div>
        ) : null}

        {analysis && analysis.risks.length > 0 ? (
          <div className="stack">
            {analysis.risks.map((risk, index) => (
              <div key={`${risk.code}-${index}`} className={`alert-card alert-card--${risk.level.toLowerCase()}`}>
                <strong>{risk.level}</strong>
                <p>{riskMessage(risk, language)}</p>
              </div>
            ))}
          </div>
        ) : null}

        {analysis && analysis.risks.length === 0 ? (
          <div className="callout">
            <strong>{copy.safety.noMajor}</strong>
            <p>{copy.safety.noMajorBody}</p>
          </div>
        ) : null}

        {analysis?.bone_risk ? (
          <div className="alert-card alert-card--medium">
            <strong>{copy.safety.boneRisk}</strong>
            <p>{boneRiskMessage(language)}</p>
          </div>
        ) : null}
      </article>

      <article className="panel">
        <p className="eyebrow">{copy.safety.hctPanel}</p>
        <h2>{analysis ? hctLabel(analysis.hct_evaluation.level) : copy.common.noPreview}</h2>
        {analysis ? (
          <>
            <p className="muted">
              {analysis.hct_evaluation.measured ? copy.safety.hctMeasured : copy.safety.hctProxy}
            </p>
            {analysis.hct_evaluation.reasons.length > 0 ? (
              <ul>
                {analysis.hct_evaluation.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            ) : null}
            <p className="muted">
              Hct {analysis.hct_evaluation.thresholds.hct_warn.toFixed(2)}+ /{" "}
              {analysis.hct_evaluation.thresholds.hct_critical.toFixed(2)}+ · Hb{" "}
              {analysis.hct_evaluation.thresholds.hb_warn.toFixed(1)}+ /{" "}
              {analysis.hct_evaluation.thresholds.hb_critical.toFixed(1)}+ g/dL
            </p>
          </>
        ) : null}
      </article>

      <article className="panel panel--wide">
        <div className="panel__row">
          <div>
            <p className="eyebrow">{copy.safety.monitoring}</p>
            <h2>{copy.safety.followUp}</h2>
          </div>
          <p className="muted">{copy.safety.simplified}</p>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{copy.safety.tableChecks}</th>
                <th>{copy.safety.tableWhy}</th>
              </tr>
            </thead>
            <tbody>
              {monitoringRows.map((row) => (
                <tr key={row.item}>
                  <td>{row.item}</td>
                  <td>{row.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
