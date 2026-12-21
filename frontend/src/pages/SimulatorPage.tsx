import { startTransition, useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { getDrugs, simulate } from "../api/client";
import { ROUTE_OPTIONS, useI18n } from "../i18n";
import { useProjectStore } from "../store/projectStore";
import type { DrugPayload, Regimen, RouteType } from "../types/api";

type ValidationMessage = {
  level: "error" | "warning";
  text: string;
};

function validateSimulationInputs(
  profile: ReturnType<typeof useProjectStore.getState>["profile"],
  regimens: Regimen[],
  drugCatalog: DrugPayload[],
  days: number,
  resolution: number,
  text: ReturnType<typeof useI18n>["copy"]["simulator"]["validation"],
): ValidationMessage[] {
  const messages: ValidationMessage[] = [];
  const drugMap = new Map(drugCatalog.map((drug) => [drug.name, drug]));

  if (!Number.isFinite(profile.age) || profile.age < 10 || profile.age > 100) {
    messages.push({ level: "error", text: text.age });
  }
  if (!Number.isFinite(profile.weight_kg) || profile.weight_kg < 25 || profile.weight_kg > 250) {
    messages.push({ level: "error", text: text.weight });
  }
  if (!Number.isFinite(profile.height_cm) || profile.height_cm < 120 || profile.height_cm > 230) {
    messages.push({ level: "error", text: text.height });
  }
  if ((profile.ast ?? 0) > 40 || (profile.alt ?? 0) > 40) {
    messages.push({ level: "warning", text: text.liver });
  }
  if (!Number.isFinite(days) || days < 1 || days > 365) {
    messages.push({ level: "error", text: text.days });
  }
  if (!Number.isFinite(resolution) || resolution < 2 || resolution > 240) {
    messages.push({ level: "error", text: text.resolution });
  }
  if (regimens.length === 0) {
    messages.push({ level: "error", text: text.regimenRequired });
  }

  regimens.forEach((regimen, index) => {
    const label = `Regimen ${index + 1}`;
    const catalogItem = drugMap.get(regimen.drug_name);
    if (!regimen.drug_name) {
      messages.push({ level: "error", text: `${label}: ${text.drugRequired}` });
    } else if (drugCatalog.length > 0 && !catalogItem) {
      messages.push({ level: "warning", text: `${label}: ${text.drugUnknown}` });
    }
    if (!Number.isFinite(regimen.dose_mg) || regimen.dose_mg <= 0) {
      messages.push({ level: "error", text: `${label}: ${text.dosePositive}` });
    }
    if (catalogItem && regimen.dose_mg > catalogItem.max_safe_dose_mg) {
      messages.push({
        level: "warning",
        text: `${label}: ${text.doseHigh} (${catalogItem.max_safe_dose_mg}mg)`,
      });
    }
    if (!Number.isFinite(regimen.interval_days) || regimen.interval_days <= 0) {
      messages.push({ level: "error", text: `${label}: ${text.intervalPositive}` });
    }
    if (!Number.isFinite(regimen.offset_days) || regimen.offset_days < 0) {
      messages.push({ level: "error", text: `${label}: ${text.offsetPositive}` });
    }
    if (!Number.isFinite(regimen.duration_days) || regimen.duration_days < 1) {
      messages.push({ level: "error", text: `${label}: ${text.durationPositive}` });
    }
  });

  return messages;
}

export function SimulatorPage() {
  const { copy, routeLabel } = useI18n();
  const apiBaseUrl = useProjectStore((state) => state.apiBaseUrl);
  const drugCatalog = useProjectStore((state) => state.drugCatalog);
  const setDrugCatalog = useProjectStore((state) => state.setDrugCatalog);
  const profile = useProjectStore((state) => state.profile);
  const regimens = useProjectStore((state) => state.regimens);
  const compareMode = useProjectStore((state) => state.compareMode);
  const comparisonRegimens = useProjectStore((state) => state.comparisonRegimens);
  const labs = useProjectStore((state) => state.labs);
  const calibrationFactors = useProjectStore((state) => state.calibrationFactors);
  const surgeryPlan = useProjectStore((state) => state.surgeryPlan);
  const settings = useProjectStore((state) => state.settings);
  const latestSimulation = useProjectStore((state) => state.latestSimulation);
  const latestComparisonSimulation = useProjectStore((state) => state.latestComparisonSimulation);
  const setLatestSimulation = useProjectStore((state) => state.setLatestSimulation);
  const setLatestComparisonSimulation = useProjectStore((state) => state.setLatestComparisonSimulation);
  const addRegimen = useProjectStore((state) => state.addRegimen);
  const updateRegimen = useProjectStore((state) => state.updateRegimen);
  const removeRegimen = useProjectStore((state) => state.removeRegimen);
  const addComparisonRegimen = useProjectStore((state) => state.addComparisonRegimen);
  const updateComparisonRegimen = useProjectStore((state) => state.updateComparisonRegimen);
  const removeComparisonRegimen = useProjectStore((state) => state.removeComparisonRegimen);
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const unit = settings.default_unit;
  const days = settings.default_simulation_days;
  const resolution = settings.default_resolution;
  const validationMessages = validateSimulationInputs(profile, regimens, drugCatalog, days, resolution, copy.simulator.validation);
  const comparisonValidationMessages = compareMode
    ? validateSimulationInputs(profile, comparisonRegimens, drugCatalog, days, resolution, copy.simulator.validation)
    : [];
  const allValidationMessages = [...validationMessages, ...comparisonValidationMessages];
  const validationErrors = allValidationMessages.filter((message) => message.level === "error");

  useEffect(() => {
    if (drugCatalog.length > 0) {
      return;
    }
    getDrugs(apiBaseUrl)
      .then(setDrugCatalog)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Failed to load drugs"));
  }, [apiBaseUrl, drugCatalog.length, setDrugCatalog]);

  const chartData = useMemo(() => {
    if (!latestSimulation) {
      return [];
    }
    const series =
      unit === "nmol/L" && latestSimulation.concentration_nmol_l
        ? latestSimulation.concentration_nmol_l
        : latestSimulation.concentration_ng_dl;
    const comparisonSeries =
      compareMode && latestComparisonSimulation
        ? unit === "nmol/L"
          ? (latestComparisonSimulation.concentration_nmol_l ??
            latestComparisonSimulation.concentration_ng_dl.map((value) => value * 3.6713))
          : latestComparisonSimulation.concentration_ng_dl
        : null;
    const labByNearestDay = new Map<number, number>();
    for (const lab of labs) {
      const labDay = lab.day;
      if (labDay == null || !Number.isFinite(labDay)) {
        continue;
      }
      const nearestIndex = latestSimulation.t_days.reduce((bestIndex, day, index) => {
        const bestDistance = Math.abs(latestSimulation.t_days[bestIndex] - labDay);
        const distance = Math.abs(day - labDay);
        return distance < bestDistance ? index : bestIndex;
      }, 0);
      const labValue = unit === "nmol/L" ? lab.t_ng_dl * 3.6713 : lab.t_ng_dl;
      labByNearestDay.set(nearestIndex, Number(labValue.toFixed(2)));
    }
    return latestSimulation.t_days.map((day, index) => ({
      day: Number(day.toFixed(2)),
      concentration: Number(series[index].toFixed(2)),
      comparison: comparisonSeries?.[index] != null ? Number(comparisonSeries[index].toFixed(2)) : null,
      lab: labByNearestDay.get(index) ?? null,
    }));
  }, [compareMode, labs, latestComparisonSimulation, latestSimulation, unit]);

  const rmse = useMemo(() => {
    if (!latestSimulation || labs.length === 0) {
      return null;
    }
    const errors: number[] = [];
    for (const lab of labs) {
      if (lab.day == null || !Number.isFinite(lab.day)) {
        continue;
      }
      const nearestIndex = latestSimulation.t_days.reduce((bestIndex, day, index) => {
        const bestDistance = Math.abs(latestSimulation.t_days[bestIndex] - Number(lab.day));
        const distance = Math.abs(day - Number(lab.day));
        return distance < bestDistance ? index : bestIndex;
      }, 0);
      const predicted = latestSimulation.concentration_ng_dl[nearestIndex];
      if (predicted != null) {
        errors.push(predicted - lab.t_ng_dl);
      }
    }
    if (errors.length === 0) {
      return null;
    }
    const mse = errors.reduce((sum, errorValue) => sum + errorValue ** 2, 0) / errors.length;
    return Math.sqrt(mse);
  }, [labs, latestSimulation]);

  const reliabilityLabel = useMemo(() => {
    if (rmse == null) {
      return null;
    }
    if (rmse < 25) {
      return copy.simulator.reliabilityExcellent;
    }
    if (rmse < 50) {
      return copy.simulator.reliabilityGood;
    }
    if (rmse < 100) {
      return copy.simulator.reliabilityCaution;
    }
    return copy.simulator.reliabilityRecalibrate;
  }, [copy.simulator, rmse]);

  const handleRun = async () => {
    setError(null);
    if (validationErrors.length > 0) {
      setError(copy.simulator.errorsBeforeRun);
      return;
    }
    setIsPending(true);
    try {
      const response = await simulate(
        {
          profile,
          regimens,
          days,
          resolution,
          calibration_factors: calibrationFactors,
          stop_day: surgeryPlan.enabled ? surgeryPlan.stop_day : null,
          resume_day: surgeryPlan.enabled ? surgeryPlan.resume_day : null,
          unit,
        },
        apiBaseUrl,
      );
      const comparisonResponse =
        compareMode && comparisonRegimens.length > 0
          ? await simulate(
              {
                profile,
                regimens: comparisonRegimens,
                days,
                resolution,
                calibration_factors: calibrationFactors,
                stop_day: surgeryPlan.enabled ? surgeryPlan.stop_day : null,
                resume_day: surgeryPlan.enabled ? surgeryPlan.resume_day : null,
                unit,
              },
              apiBaseUrl,
            )
          : null;
      startTransition(() => {
        setLatestSimulation(response);
        setLatestComparisonSimulation(comparisonResponse);
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.simulator.errorsBeforeRun);
    } finally {
      setIsPending(false);
    }
  };

  const additionalRegimens = regimens.slice(1);
  const additionalComparisonRegimens = comparisonRegimens.slice(1);
  const displayRmse = rmse == null ? null : unit === "nmol/L" ? rmse * 3.6713 : rmse;

  return (
    <section className="grid app-grid">
      <article className="panel panel--wide">
        <div className="panel__row">
          <div>
            <p className="eyebrow">{copy.simulator.regimens}</p>
            <h2>{copy.layout.extraRegimens}</h2>
          </div>
          <button className="button button--ghost" onClick={addRegimen}>
            {copy.simulator.addRegimen}
          </button>
        </div>
        {additionalRegimens.length > 0 ? (
          <div className="stack">
            {additionalRegimens.map((regimen, offsetIndex) => {
              const index = offsetIndex + 1;
              return (
                <div key={regimen.id ?? index} className="regimen-card">
                  <label>
                    {copy.simulator.drug}
                    <select
                      value={regimen.drug_name}
                      onChange={(event) => {
                        const selected = drugCatalog.find((drug) => drug.name === event.target.value);
                        updateRegimen(index, {
                          drug_name: event.target.value,
                          route: selected?.route ?? regimen.route,
                          dose_mg: selected?.default_dose_mg ?? regimen.dose_mg,
                        });
                      }}
                    >
                      {drugCatalog.map((drug) => (
                        <option key={drug.name} value={drug.name}>
                          {drug.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {copy.simulator.route}
                    <select
                      value={regimen.route ?? "Injection"}
                      onChange={(event) => updateRegimen(index, { route: event.target.value as RouteType })}
                    >
                      {ROUTE_OPTIONS.map((route) => (
                        <option key={route} value={route}>
                          {routeLabel(route)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {copy.simulator.dose}
                    <input
                      type="number"
                      value={regimen.dose_mg}
                      onChange={(event) => updateRegimen(index, { dose_mg: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    {copy.simulator.interval}
                    <input
                      type="number"
                      value={regimen.interval_days}
                      onChange={(event) => updateRegimen(index, { interval_days: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    {copy.simulator.offset}
                    <input
                      type="number"
                      value={regimen.offset_days}
                      onChange={(event) => updateRegimen(index, { offset_days: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    {copy.simulator.duration}
                    <input
                      type="number"
                      value={regimen.duration_days}
                      onChange={(event) => updateRegimen(index, { duration_days: Number(event.target.value) })}
                    />
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={regimen.is_cycling}
                      onChange={(event) => updateRegimen(index, { is_cycling: event.target.checked })}
                    />
                    {copy.simulator.cycling}
                  </label>
                  <button className="button button--danger" onClick={() => removeRegimen(index)} disabled={regimens.length === 1}>
                    {copy.common.remove}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="muted">{copy.simulator.noAdditionalRegimens}</p>
        )}
        {compareMode ? (
          <div className="section-gap">
            <div className="panel__row">
              <div>
                <p className="eyebrow">{copy.layout.scenarioB}</p>
                <h3>{copy.layout.extraRegimens}</h3>
              </div>
              <button className="button button--ghost" onClick={addComparisonRegimen}>
                {copy.simulator.addComparisonRegimen}
              </button>
            </div>
            {additionalComparisonRegimens.length > 0 ? (
              <div className="stack">
                {additionalComparisonRegimens.map((regimen, offsetIndex) => {
                  const index = offsetIndex + 1;
                  return (
                    <div key={regimen.id ?? index} className="regimen-card">
                      <label>
                        {copy.simulator.drug}
                        <select
                          value={regimen.drug_name}
                          onChange={(event) => {
                            const selected = drugCatalog.find((drug) => drug.name === event.target.value);
                            updateComparisonRegimen(index, {
                              drug_name: event.target.value,
                              route: selected?.route ?? regimen.route,
                              dose_mg: selected?.default_dose_mg ?? regimen.dose_mg,
                            });
                          }}
                        >
                          {drugCatalog.map((drug) => (
                            <option key={drug.name} value={drug.name}>
                              {drug.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {copy.simulator.route}
                        <select
                          value={regimen.route ?? "Injection"}
                          onChange={(event) => updateComparisonRegimen(index, { route: event.target.value as RouteType })}
                        >
                          {ROUTE_OPTIONS.map((route) => (
                            <option key={route} value={route}>
                              {routeLabel(route)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {copy.simulator.dose}
                        <input
                          type="number"
                          value={regimen.dose_mg}
                          onChange={(event) => updateComparisonRegimen(index, { dose_mg: Number(event.target.value) })}
                        />
                      </label>
                      <label>
                        {copy.simulator.interval}
                        <input
                          type="number"
                          value={regimen.interval_days}
                          onChange={(event) => updateComparisonRegimen(index, { interval_days: Number(event.target.value) })}
                        />
                      </label>
                      <label>
                        {copy.simulator.offset}
                        <input
                          type="number"
                          value={regimen.offset_days}
                          onChange={(event) => updateComparisonRegimen(index, { offset_days: Number(event.target.value) })}
                        />
                      </label>
                      <label>
                        {copy.simulator.duration}
                        <input
                          type="number"
                          value={regimen.duration_days}
                          onChange={(event) => updateComparisonRegimen(index, { duration_days: Number(event.target.value) })}
                        />
                      </label>
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={regimen.is_cycling}
                          onChange={(event) => updateComparisonRegimen(index, { is_cycling: event.target.checked })}
                        />
                        {copy.simulator.cycling}
                      </label>
                      <button className="button button--danger" onClick={() => removeComparisonRegimen(index)}>
                        {copy.common.remove}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="muted">{copy.simulator.noAdditionalRegimens}</p>
            )}
          </div>
        ) : null}
      </article>

      <article className="panel panel--wide">
        <p className="eyebrow">Curve</p>
        <div className="panel__row">
          <h2>{copy.simulator.curve}</h2>
          <button className="button" onClick={handleRun} disabled={isPending}>
            {isPending ? copy.common.loading : copy.simulator.run}
          </button>
        </div>
        {error ? <p className="error-text">{error}</p> : null}
        {allValidationMessages.length > 0 ? (
          <div className="stack section-gap">
            {allValidationMessages.map((message, index) => (
              <div key={`${message.text}-${index}`} className={`alert-card alert-card--${message.level === "error" ? "high" : "medium"}`}>
                <strong>{message.level.toUpperCase()}</strong>
                <p>{message.text}</p>
              </div>
            ))}
          </div>
        ) : null}
        <div className="chart-card">
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
              <XAxis dataKey="day" stroke="#b8c0d8" />
              <YAxis stroke="#b8c0d8" />
              <Tooltip />
              <Legend />
              <Line name={copy.layout.scenarioA} type="monotone" dataKey="concentration" stroke="#5b9bf0" dot={false} strokeWidth={2.5} />
              {compareMode ? (
                <Line name={copy.layout.scenarioB} type="monotone" dataKey="comparison" stroke="#f0a35b" dot={false} strokeWidth={2.2} />
              ) : null}
              {labs.length > 0 ? (
                <Line
                  name={copy.simulator.labOverlay}
                  type="monotone"
                  dataKey="lab"
                  stroke="transparent"
                  dot={{ stroke: "#ffd166", strokeWidth: 2, r: 4 }}
                  activeDot={{ r: 5 }}
                />
              ) : null}
            </LineChart>
          </ResponsiveContainer>
        </div>
        {latestSimulation ? (
          <div className="metric-grid">
            <div className="metric-card">
              <span>{copy.simulator.peak}</span>
              <strong>{latestSimulation.summary.peak.toFixed(1)}</strong>
            </div>
            <div className="metric-card">
              <span>{copy.simulator.trough}</span>
              <strong>{latestSimulation.summary.trough.toFixed(1)}</strong>
            </div>
            <div className="metric-card">
              <span>{copy.simulator.average}</span>
              <strong>{latestSimulation.summary.average.toFixed(1)}</strong>
            </div>
            <div className="metric-card">
              <span>{copy.simulator.fluctuation}</span>
              <strong>{latestSimulation.summary.fluctuation.toFixed(1)}%</strong>
            </div>
            <div className="metric-card">
              <span>{copy.simulator.maxSlope}</span>
              <strong>{latestSimulation.summary.max_slope.toFixed(1)}</strong>
            </div>
            <div className="metric-card">
              <span>{copy.simulator.rmse}</span>
              <strong>{displayRmse !== null ? `${displayRmse.toFixed(1)} ${unit}` : "N/A"}</strong>
            </div>
            <div className="metric-card">
              <span>{copy.simulator.reliability}</span>
              <strong>{reliabilityLabel ?? "N/A"}</strong>
            </div>
            {compareMode && latestComparisonSimulation ? (
              <div className="metric-card">
                <span>{copy.simulator.compareDelta}</span>
                <strong>{(latestSimulation.summary.average - latestComparisonSimulation.summary.average).toFixed(1)}</strong>
              </div>
            ) : null}
          </div>
        ) : null}
        {latestSimulation ? (
          <div className="callout">
            <strong>{copy.simulator.monitoringGuide}</strong>
            <p>{copy.safety.monitorReasons.testosterone}</p>
          </div>
        ) : null}
      </article>
    </section>
  );
}
