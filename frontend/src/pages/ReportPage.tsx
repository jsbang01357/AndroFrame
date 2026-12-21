import { useState } from "react";

import { useI18n } from "../i18n";
import { useProjectStore } from "../store/projectStore";
import {
  downloadPatientDbCsv,
  downloadPatientDbJson,
  parsePatientDbFile,
} from "../utils/emrFile";
import { downloadIcsFile } from "../utils/icsFile";
import { downloadPdfReport } from "../utils/pdfFile";
import { downloadProjectFile, toProjectEnvelope } from "../utils/projectFile";
import { downloadHtmlReport } from "../utils/reportHtmlFile";

export function ReportPage() {
  const { copy } = useI18n();
  const [selectedPatient, setSelectedPatient] = useState("");
  const [emrMessage, setEmrMessage] = useState<string | null>(null);
  const apiBaseUrl = useProjectStore((state) => state.apiBaseUrl);
  const latestSimulation = useProjectStore((state) => state.latestSimulation);
  const latestComparisonSimulation = useProjectStore((state) => state.latestComparisonSimulation);
  const latestValidation = useProjectStore((state) => state.latestValidation);
  const profile = useProjectStore((state) => state.profile);
  const regimens = useProjectStore((state) => state.regimens);
  const compareMode = useProjectStore((state) => state.compareMode);
  const comparisonRegimens = useProjectStore((state) => state.comparisonRegimens);
  const labs = useProjectStore((state) => state.labs);
  const calibrationFactors = useProjectStore((state) => state.calibrationFactors);
  const surgeryPlan = useProjectStore((state) => state.surgeryPlan);
  const settings = useProjectStore((state) => state.settings);
  const safetyChecklist = useProjectStore((state) => state.safetyChecklist);
  const patientDb = useProjectStore((state) => state.patientDb);
  const setPatientDb = useProjectStore((state) => state.setPatientDb);
  const upsertPatientDbEntry = useProjectStore((state) => state.upsertPatientDbEntry);
  const importProject = useProjectStore((state) => state.importProject);

  const project = {
    profile,
    regimens,
    compare_mode: compareMode,
    comparison_regimens: comparisonRegimens,
    labs,
    calibration_factors: calibrationFactors,
    surgery_plan: surgeryPlan,
    settings,
    safety_checklist: safetyChecklist,
  };
  const safetyFlagCount =
    Number(safetyChecklist.is_smoker) +
    Number(safetyChecklist.history_vte) +
    Number(safetyChecklist.has_migraine) +
    Number(safetyChecklist.has_uterus_ovaries) +
    Number(safetyChecklist.recent_bleeding) +
    safetyChecklist.selected_interactors.length;
  const currentPatientLabel = `${profile.name || copy.layout.patientName} (${profile.patient_id || copy.layout.patientId})`;
  const patientLabels = Object.keys(patientDb);

  const handleDbImport = (file: File) => {
    void parsePatientDbFile(file)
      .then((nextDb) => {
        const merged = { ...patientDb, ...nextDb };
        setPatientDb(merged);
        setSelectedPatient(Object.keys(nextDb)[0] ?? "");
        setEmrMessage(copy.settings.imported);
      })
      .catch((cause) => setEmrMessage(cause instanceof Error ? cause.message : "Import failed"));
  };

  return (
    <section className="grid two-up">
      <article className="panel">
        <p className="eyebrow">{copy.report.summary}</p>
        <h2>{copy.report.snapshot}</h2>
        <div className="metric-grid metric-grid--compact">
          <div className="metric-card">
            <span>{copy.report.regimens}</span>
            <strong>{regimens.length + (compareMode ? comparisonRegimens.length : 0)}</strong>
          </div>
          <div className="metric-card">
            <span>{copy.report.labs}</span>
            <strong>{labs.length}</strong>
          </div>
          <div className="metric-card">
            <span>{copy.report.safetyFlags}</span>
            <strong>{safetyFlagCount}</strong>
          </div>
          <div className="metric-card">
            <span>{copy.report.validationRows}</span>
            <strong>{latestValidation?.metrics.n ?? 0}</strong>
          </div>
        </div>
      </article>

      <article className="panel">
        <p className="eyebrow">{copy.report.export}</p>
        <h2>{copy.report.exportNow}</h2>
        <div className="stack">
          <button className="button" onClick={() => downloadProjectFile(toProjectEnvelope(project))}>
            {copy.report.exportJson}
          </button>
          <button className="button button--ghost" onClick={() => downloadIcsFile(project)}>
            {copy.report.exportIcs}
          </button>
          <button
            className="button button--ghost"
            onClick={() =>
              downloadHtmlReport({
                project,
                latestSimulation,
                latestComparisonSimulation,
                latestValidation,
                safetyChecklist,
              })
            }
          >
            {copy.report.exportHtml}
          </button>
          <button
            className="button button--ghost"
            onClick={() => {
              void downloadPdfReport({
                project,
                latestSimulation,
                latestComparisonSimulation,
                latestValidation,
                safetyChecklist,
              }, apiBaseUrl);
            }}
          >
            {copy.report.exportPdf}
          </button>
          <div className="callout">
            <strong>{copy.report.legacyOnly}</strong>
            <p>{copy.report.legacyBody}</p>
          </div>
        </div>
      </article>

      <article className="panel panel--wide">
        <div className="panel__row">
          <div>
            <p className="eyebrow">{copy.report.emrSidecar}</p>
            <h2>{copy.report.emrSidecar}</h2>
            <p>{copy.report.localDbBody}</p>
          </div>
          <div className="metric-card">
            <span>{copy.report.patientCount}</span>
            <strong>{patientLabels.length}</strong>
          </div>
        </div>
        {emrMessage ? <p className="settings-message">{emrMessage}</p> : null}
        <div className="settings-action-row">
          <button
            className="button"
            onClick={() => {
              upsertPatientDbEntry(currentPatientLabel, project);
              setSelectedPatient(currentPatientLabel);
              setEmrMessage(`${copy.report.saveCurrentPatient}: ${currentPatientLabel}`);
            }}
          >
            {copy.report.saveCurrentPatient}
          </button>
          <button className="button button--ghost" onClick={() => downloadPatientDbJson(patientDb)}>
            {copy.report.exportDbJson}
          </button>
          <button className="button button--ghost" onClick={() => downloadPatientDbCsv(patientDb)}>
            {copy.report.exportDbCsv}
          </button>
          <label className="button button--ghost button--inline">
            {copy.report.importDb}
            <input
              hidden
              type="file"
              accept=".json,.csv"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  handleDbImport(file);
                }
              }}
            />
          </label>
        </div>
        {patientLabels.length > 0 ? (
          <div className="form-grid section-gap">
            <label>
              {copy.report.selectedPatient}
              <select
                value={selectedPatient || patientLabels[0]}
                onChange={(event) => setSelectedPatient(event.target.value)}
              >
                {patientLabels.map((label) => (
                  <option key={label} value={label}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="button button--inline"
              onClick={() => {
                const label = selectedPatient || patientLabels[0];
                const projectToLoad = patientDb[label];
                if (projectToLoad) {
                  importProject(toProjectEnvelope(projectToLoad));
                  setEmrMessage(`${copy.report.loadPatient}: ${label}`);
                }
              }}
            >
              {copy.report.loadPatient}
            </button>
          </div>
        ) : (
          <p className="muted">{copy.report.noPatients}</p>
        )}
      </article>

      <article className="panel panel--wide">
        <div className="panel__row">
          <div>
            <p className="eyebrow">Simulation</p>
            <h2>{copy.report.preview}</h2>
          </div>
          <p className="muted">{copy.report.previewBody}</p>
        </div>
        {latestSimulation ? (
          <div className="metric-grid">
            <div className="metric-card">
              <span>Peak</span>
              <strong>{latestSimulation.summary.peak.toFixed(1)}</strong>
            </div>
            <div className="metric-card">
              <span>Trough</span>
              <strong>{latestSimulation.summary.trough.toFixed(1)}</strong>
            </div>
            <div className="metric-card">
              <span>Average</span>
              <strong>{latestSimulation.summary.average.toFixed(1)}</strong>
            </div>
            <div className="metric-card">
              <span>Max slope</span>
              <strong>{latestSimulation.summary.max_slope.toFixed(1)}</strong>
            </div>
          </div>
        ) : (
          <div className="callout">
            <strong>{copy.common.noSimulation}</strong>
            <p>{copy.simulator.runFirst}</p>
          </div>
        )}
      </article>

      <article className="panel">
        <p className="eyebrow">{copy.report.surgery}</p>
        <h2>{copy.surgery.plan}</h2>
        <ul className="plain-list">
          <li>{copy.surgery.enable}: {surgeryPlan.enabled ? "on" : "off"}</li>
          <li>{copy.surgery.surgeryType}: {surgeryPlan.selected_surgery_type ?? "-"}</li>
          <li>{copy.surgery.anesthesiaType}: {surgeryPlan.anesthesia_type ?? "-"}</li>
          <li>{copy.surgery.stopDay}: {surgeryPlan.stop_day ?? "-"}</li>
          <li>{copy.surgery.surgeryDay}: {surgeryPlan.surgery_day ?? "-"}</li>
          <li>{copy.surgery.resumeDay}: {surgeryPlan.resume_day ?? "-"}</li>
          <li>{copy.surgery.threshold}: {surgeryPlan.safe_threshold_ng_dl ?? 700} ng/dL</li>
        </ul>
      </article>

      <article className="panel">
        <p className="eyebrow">{copy.report.calibration}</p>
        <h2>{copy.calibration.current}</h2>
        {Object.keys(calibrationFactors).length > 0 ? (
          <div className="stack">
            {Object.entries(calibrationFactors).map(([route, factor]) => (
              <div key={route} className="list-row">
                <span>{route}</span>
                <strong>{factor.toFixed(3)}x</strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">{copy.report.noFactors}</p>
        )}
      </article>
    </section>
  );
}
