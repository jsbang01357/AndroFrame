import Papa from "papaparse";
import { useDeferredValue, useState } from "react";

import { validateBatch } from "../api/client";
import { useI18n } from "../i18n";
import { useProjectStore } from "../store/projectStore";
import type { ValidationInputRow } from "../types/api";

export function ValidationPage() {
  const { copy } = useI18n();
  const apiBaseUrl = useProjectStore((state) => state.apiBaseUrl);
  const latestValidation = useProjectStore((state) => state.latestValidation);
  const setLatestValidation = useProjectStore((state) => state.setLatestValidation);
  const [rows, setRows] = useState<ValidationInputRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const deferredRows = useDeferredValue(rows);

  const handleFile = async (file: File) => {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true });
    const nextRows = parsed.data.map((row, index) => ({
      study_id: row.study_id || `row-${index + 1}`,
      drug_name: row.drug_name,
      route: (row.route as ValidationInputRow["route"]) || null,
      dose_mg: Number(row.dose_mg),
      interval_days: Number(row.interval_days),
      days_since_last_dose: row.days_since_last_dose ? Number(row.days_since_last_dose) : null,
      observed_t_ng_dl: Number(row.observed_t_ng_dl),
    }));
    setRows(nextRows);
  };

  const handleValidate = async () => {
    setError(null);
    setIsLoading(true);
    try {
      const result = await validateBatch(rows, apiBaseUrl);
      setLatestValidation(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Validation failed");
    } finally {
      setIsLoading(false);
    }
  };

  const handleExport = () => {
    if (!latestValidation) {
      return;
    }
    const header = [
      "study_id",
      "drug_name",
      "dose_mg",
      "interval_days",
      "days_since_last_dose",
      "observed_t_ng_dl",
      "predicted_t_ng_dl",
      "error",
      "absolute_error",
    ];
    const lines = latestValidation.rows.map((row) =>
      [
        row.study_id,
        row.drug_name,
        row.dose_mg,
        row.interval_days,
        row.days_since_last_dose,
        row.observed_t_ng_dl,
        row.predicted_t_ng_dl,
        row.error,
        row.absolute_error,
      ].join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "androframe-validation-results.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="grid two-up">
      <article className="panel">
        <p className="eyebrow">{copy.validation.import}</p>
        <h2>{copy.validation.batch}</h2>
        <input
          type="file"
          aria-label={copy.validation.import}
          accept=".csv"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              void handleFile(file);
            }
          }}
        />
        <button className="button" onClick={handleValidate} disabled={rows.length === 0 || isLoading}>
          {isLoading ? copy.common.loading : copy.validation.run}
        </button>
        {error ? <p className="error-text">{error}</p> : null}
      </article>
      <article className="panel">
        <p className="eyebrow">{copy.validation.preview}</p>
        <h2>{`${deferredRows.length}${copy.validation.rowsLoaded}`}</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{copy.validation.study}</th>
                <th>{copy.validation.drug}</th>
                <th>{copy.validation.dose}</th>
                <th>{copy.validation.observed}</th>
              </tr>
            </thead>
            <tbody>
              {deferredRows.slice(0, 8).map((row) => (
                <tr key={row.study_id}>
                  <td>{row.study_id}</td>
                  <td>{row.drug_name}</td>
                  <td>{row.dose_mg}</td>
                  <td>{row.observed_t_ng_dl}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
      {latestValidation ? (
        <article className="panel panel--wide">
          <div className="panel__row">
            <div>
              <p className="eyebrow">{copy.validation.result}</p>
              <h2>{copy.validation.metrics}</h2>
            </div>
            <button className="button button--ghost" onClick={handleExport}>
              {copy.common.exportCsv}
            </button>
          </div>
          <div className="metric-grid">
            <div className="metric-card">
              <span>N</span>
              <strong>{latestValidation.metrics.n}</strong>
            </div>
            <div className="metric-card">
              <span>MAE</span>
              <strong>{latestValidation.metrics.mae.toFixed(2)}</strong>
            </div>
            <div className="metric-card">
              <span>RMSE</span>
              <strong>{latestValidation.metrics.rmse.toFixed(2)}</strong>
            </div>
            <div className="metric-card">
              <span>Bias</span>
              <strong>{latestValidation.metrics.bias.toFixed(2)}</strong>
            </div>
          </div>
        </article>
      ) : null}
    </section>
  );
}
