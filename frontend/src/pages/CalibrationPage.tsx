import { useState } from "react";

import { simulate } from "../api/client";
import { ROUTE_OPTIONS, useI18n } from "../i18n";
import { useProjectStore } from "../store/projectStore";
import type { RouteType } from "../types/api";

export function CalibrationPage() {
  const { copy, routeLabel } = useI18n();
  const apiBaseUrl = useProjectStore((state) => state.apiBaseUrl);
  const profile = useProjectStore((state) => state.profile);
  const regimens = useProjectStore((state) => state.regimens);
  const labs = useProjectStore((state) => state.labs);
  const calibrationFactors = useProjectStore((state) => state.calibrationFactors);
  const setCalibrationFactor = useProjectStore((state) => state.setCalibrationFactor);
  const addLabRecord = useProjectStore((state) => state.addLabRecord);
  const removeLabRecord = useProjectStore((state) => state.removeLabRecord);
  const [route, setRoute] = useState<RouteType>("Injection");
  const [labDay, setLabDay] = useState(14);
  const [observed, setObserved] = useState(150);
  const [suggestedFactor, setSuggestedFactor] = useState<number | null>(null);

  const handleEstimate = async () => {
    const response = await simulate(
      {
        profile,
        regimens,
        days: Math.max(30, labDay + 2),
        resolution: 24,
        calibration_factors: calibrationFactors,
        unit: "ng/dL",
      },
      apiBaseUrl,
    );
    const closestIndex = response.t_days.findIndex((day) => day >= labDay);
    const predicted = response.concentration_ng_dl[Math.max(0, closestIndex)];
    const factor = predicted > 0 ? observed / predicted : 1;
    setSuggestedFactor(Number(factor.toFixed(3)));
  };

  return (
    <section className="grid two-up">
      <article className="panel">
        <p className="eyebrow">{copy.calibration.estimator}</p>
        <div className="form-grid">
          <label>
            {copy.calibration.route}
            <select value={route} onChange={(event) => setRoute(event.target.value as RouteType)}>
              {ROUTE_OPTIONS.filter((option) => ["Injection", "Oral", "Transdermal", "Sublingual"].includes(option)).map((option) => (
                <option key={option} value={option}>
                  {routeLabel(option)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {copy.calibration.labDay}
            <input type="number" value={labDay} onChange={(event) => setLabDay(Number(event.target.value))} />
          </label>
          <label>
            {copy.calibration.observed}
            <input type="number" value={observed} onChange={(event) => setObserved(Number(event.target.value))} />
          </label>
        </div>
        <button className="button" onClick={() => void handleEstimate()}>
          {copy.calibration.estimate}
        </button>
        {suggestedFactor !== null ? (
          <div className="callout">
            {copy.calibration.suggested}: <strong>{suggestedFactor}</strong>
            <button
              className="button button--ghost"
              onClick={() => {
                setCalibrationFactor(route, suggestedFactor);
                addLabRecord({
                  id: crypto.randomUUID(),
                  day: labDay,
                  date: null,
                  t_ng_dl: observed,
                  route,
                  note: "Calibration record",
                });
              }}
            >
              {copy.calibration.saveRecord}
            </button>
          </div>
        ) : null}
      </article>
      <article className="panel">
        <p className="eyebrow">{copy.calibration.current}</p>
        <div className="stack">
          {Object.entries(calibrationFactors).map(([factorRoute, value]) => (
            <div key={factorRoute} className="list-row">
              <span>{routeLabel(factorRoute as RouteType)}</span>
              <strong>{value.toFixed(3)}</strong>
            </div>
          ))}
        </div>
      </article>
      <article className="panel panel--wide">
        <p className="eyebrow">{copy.calibration.history}</p>
        {labs.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{copy.calibration.route}</th>
                  <th>{copy.calibration.labDay}</th>
                  <th>{copy.calibration.observed}</th>
                  <th>{copy.common.remove}</th>
                </tr>
              </thead>
              <tbody>
                {labs.map((lab) => (
                  <tr key={lab.id ?? `${lab.route}-${lab.day}-${lab.t_ng_dl}`}>
                    <td>{routeLabel(lab.route)}</td>
                    <td>{lab.day ?? "-"}</td>
                    <td>{lab.t_ng_dl} ng/dL</td>
                    <td>
                      <button className="button button--ghost button--compact" onClick={() => removeLabRecord(lab.id)}>
                        {copy.common.remove}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">{copy.calibration.noHistory}</p>
        )}
      </article>
    </section>
  );
}
