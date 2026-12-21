import { useMemo, useState } from "react";

import { getHealth, validateProject } from "../api/client";
import { useI18n, type Language } from "../i18n";
import { useProjectStore } from "../store/projectStore";
import { downloadProjectFile, parseProjectFile, toProjectEnvelope } from "../utils/projectFile";

type SettingsSection = "overview" | "connection" | "defaults" | "files" | "privacy";

export function SettingsPage() {
  const { copy, language, setLanguage } = useI18n();
  const apiBaseUrl = useProjectStore((state) => state.apiBaseUrl);
  const health = useProjectStore((state) => state.health);
  const setApiBaseUrl = useProjectStore((state) => state.setApiBaseUrl);
  const setHealth = useProjectStore((state) => state.setHealth);
  const settings = useProjectStore((state) => state.settings);
  const setSettingsField = useProjectStore((state) => state.setSettingsField);
  const importProject = useProjectStore((state) => state.importProject);
  const onboardingDone = useProjectStore((state) => state.onboardingDone);
  const completeOnboarding = useProjectStore((state) => state.completeOnboarding);
  const resetOnboarding = useProjectStore((state) => state.resetOnboarding);
  const profile = useProjectStore((state) => state.profile);
  const regimens = useProjectStore((state) => state.regimens);
  const compareMode = useProjectStore((state) => state.compareMode);
  const comparisonRegimens = useProjectStore((state) => state.comparisonRegimens);
  const labs = useProjectStore((state) => state.labs);
  const calibrationFactors = useProjectStore((state) => state.calibrationFactors);
  const surgeryPlan = useProjectStore((state) => state.surgeryPlan);
  const safetyChecklist = useProjectStore((state) => state.safetyChecklist);
  const project = useMemo(
    () => ({
      profile,
      regimens,
      compare_mode: compareMode,
      comparison_regimens: comparisonRegimens,
      labs,
      calibration_factors: calibrationFactors,
      surgery_plan: surgeryPlan,
      settings,
      safety_checklist: safetyChecklist,
    }),
    [calibrationFactors, compareMode, comparisonRegimens, labs, profile, regimens, safetyChecklist, settings, surgeryPlan],
  );
  const safetyFlagCount =
    Number(safetyChecklist.is_smoker) +
    Number(safetyChecklist.history_vte) +
    Number(safetyChecklist.has_migraine) +
    Number(safetyChecklist.has_uterus_ovaries) +
    Number(safetyChecklist.recent_bleeding) +
    safetyChecklist.selected_interactors.length;
  const sections: Array<{ id: SettingsSection; label: string; detail: string }> = [
    { id: "overview", label: copy.settings.overview, detail: copy.settings.projectSnapshot },
    { id: "connection", label: copy.settings.connection, detail: copy.settings.apiBaseUrl },
    { id: "defaults", label: copy.settings.defaults, detail: copy.settings.defaultsBody },
    { id: "files", label: copy.settings.projectFile, detail: copy.settings.projectFileBody },
    { id: "privacy", label: copy.settings.privacy, detail: copy.settings.emrBoundary },
  ];
  const [activeSection, setActiveSection] = useState<SettingsSection>("overview");
  const [message, setMessage] = useState<string | null>(null);

  const handleHealthCheck = () => {
    void getHealth(apiBaseUrl)
      .then((nextHealth) => {
        setHealth(nextHealth);
        setMessage(`Backend OK: ${nextHealth.backend_version}`);
      })
      .catch((cause) => setMessage(cause instanceof Error ? cause.message : "Health check failed"));
  };

  const handleProjectImport = (file: File) => {
    void parseProjectFile(file)
      .then((parsed) =>
        validateProject(parsed, apiBaseUrl).then((validated) => ({
          ...validated,
          project: {
            ...validated.project,
            safety_checklist: parsed.project.safety_checklist,
          },
        })),
      )
      .then((validated) => {
        importProject(validated);
        setMessage(copy.settings.imported);
        setActiveSection("overview");
      })
      .catch((cause) => setMessage(cause instanceof Error ? cause.message : "Import failed"));
  };

  return (
    <section className="settings-shell">
      <aside className="settings-sidecar panel">
        <p className="eyebrow">{copy.settings.sidecarKicker}</p>
        <h2>{copy.settings.sidecarTitle}</h2>
        <p>{copy.settings.sidecarBody}</p>

        <div className="settings-status-stack">
          <div className="status-line">
            <span>{copy.settings.backend}</span>
            <strong>{health ? copy.settings.connected : copy.settings.notChecked}</strong>
          </div>
          <div className="status-line">
            <span>{copy.settings.localWorkspace}</span>
            <strong>{copy.common.statusOk}</strong>
          </div>
          <div className="status-line">
            <span>{copy.settings.emrBoundary}</span>
            <strong>{copy.common.statusOk}</strong>
          </div>
        </div>

        <nav className="settings-nav" aria-label={copy.layout.titles["/settings"]}>
          {sections.map((section) => (
            <button
              key={section.id}
              className={`settings-nav__item${activeSection === section.id ? " is-active" : ""}`}
              onClick={() => setActiveSection(section.id)}
            >
              <span>{section.label}</span>
              <small>{section.detail}</small>
            </button>
          ))}
        </nav>
      </aside>

      <div className="settings-workspace">
        {message ? <p className="settings-message">{message}</p> : null}

        {activeSection === "overview" ? (
          <>
            <article className="sidecar-hero panel">
              <div>
                <p className="eyebrow">{copy.settings.overview}</p>
                <h2>{copy.settings.projectSnapshot}</h2>
                <p>{copy.settings.localWorkspaceBody}</p>
              </div>
              <button className="button button--inline" onClick={() => downloadProjectFile(toProjectEnvelope(project))}>
                {copy.settings.exportJson}
              </button>
            </article>
            <section className="settings-card-grid">
              <div className="metric-card">
                <span>{copy.settings.scheduleCount}</span>
                <strong>{regimens.length}</strong>
              </div>
              <div className="metric-card">
                <span>{copy.settings.labCount}</span>
                <strong>{labs.length}</strong>
              </div>
              <div className="metric-card">
                <span>{copy.settings.safetyCount}</span>
                <strong>{safetyFlagCount}</strong>
              </div>
              <div className="metric-card">
                <span>{copy.settings.backend}</span>
                <strong>{health?.backend_version ?? "-"}</strong>
              </div>
            </section>
          </>
        ) : null}

        {activeSection === "connection" ? (
          <article className="settings-section panel">
            <div className="section-heading">
              <p className="eyebrow">{copy.settings.connection}</p>
              <h2>{copy.settings.backend}</h2>
              <p>{copy.settings.sameOriginHelp}</p>
            </div>
            <div className="setting-row">
              <div>
                <strong>{copy.settings.apiBaseUrl}</strong>
                <span>{copy.settings.sameOrigin}</span>
              </div>
              <input
                value={apiBaseUrl}
                placeholder={copy.settings.sameOrigin}
                onChange={(event) => setApiBaseUrl(event.target.value)}
              />
            </div>
            <div className="setting-row">
              <div>
                <strong>{copy.settings.backend}</strong>
                <span>{health ? `AndroFrame ${health.backend_version}` : copy.settings.notChecked}</span>
              </div>
              <button className="button button--inline" onClick={handleHealthCheck}>
                {copy.settings.checkBackend}
              </button>
            </div>
          </article>
        ) : null}

        {activeSection === "defaults" ? (
          <article className="settings-section panel">
            <div className="section-heading">
              <p className="eyebrow">{copy.settings.defaults}</p>
              <h2>{copy.settings.defaults}</h2>
              <p>{copy.settings.defaultsBody}</p>
            </div>
            <div className="settings-control-grid">
              <label>
                {copy.common.language}
                <select value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
                  <option value="KO">KO</option>
                  <option value="EN">EN</option>
                </select>
              </label>
              <label>
                {copy.settings.unit}
                <select
                  value={settings.default_unit}
                  onChange={(event) => setSettingsField("default_unit", event.target.value as "ng/dL" | "nmol/L")}
                >
                  <option value="ng/dL">ng/dL</option>
                  <option value="nmol/L">nmol/L</option>
                </select>
              </label>
              <label>
                {copy.settings.simulationDays}
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={settings.default_simulation_days}
                  onChange={(event) => setSettingsField("default_simulation_days", Number(event.target.value))}
                />
              </label>
              <label>
                {copy.settings.resolution}
                <input
                  type="number"
                  min={2}
                  max={240}
                  value={settings.default_resolution}
                  onChange={(event) => setSettingsField("default_resolution", Number(event.target.value))}
                />
              </label>
            </div>
            <div className="setting-row">
              <div>
                <strong>{copy.settings.onboarding}</strong>
                <span>{onboardingDone ? copy.settings.onboardingDone : copy.settings.onboardingPending}</span>
              </div>
              <button
                className="button button--inline"
                onClick={() => {
                  if (onboardingDone) {
                    resetOnboarding();
                    setMessage(copy.settings.onboardingReset);
                  } else {
                    completeOnboarding();
                    setMessage(copy.settings.onboardingSkipped);
                  }
                }}
              >
                {onboardingDone ? copy.settings.resetOnboarding : copy.settings.skipOnboarding}
              </button>
            </div>
          </article>
        ) : null}

        {activeSection === "files" ? (
          <article className="settings-section panel">
            <div className="section-heading">
              <p className="eyebrow">{copy.settings.projectFile}</p>
              <h2>{copy.settings.projectFile}</h2>
              <p>{copy.settings.projectFileBody}</p>
            </div>
            <div className="settings-action-row">
              <button className="button button--inline" onClick={() => downloadProjectFile(toProjectEnvelope(project))}>
                {copy.settings.exportJson}
              </button>
              <label className="button button--ghost button--inline">
                {copy.settings.importJson}
                <input
                  hidden
                  type="file"
                  accept=".json"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) {
                      handleProjectImport(file);
                    }
                  }}
                />
              </label>
            </div>
          </article>
        ) : null}

        {activeSection === "privacy" ? (
          <article className="settings-section panel">
            <div className="section-heading">
              <p className="eyebrow">{copy.settings.privacy}</p>
              <h2>{copy.settings.emrBoundary}</h2>
              <p>{copy.settings.emrBoundaryBody}</p>
            </div>
            <div className="privacy-boundary">
              {copy.settings.privacyPoints.map((point) => (
                <div key={point}>
                  <span aria-hidden="true">✓</span>
                  <strong>{point}</strong>
                </div>
              ))}
            </div>
            <div className="callout">
              <strong>{copy.settings.privacy}</strong>
              <p>{copy.settings.privacyBody}</p>
            </div>
          </article>
        ) : null}
      </div>
    </section>
  );
}
