import { useEffect } from "react";
import { Link, Navigate } from "react-router-dom";

import { getHealth } from "../api/client";
import { useI18n } from "../i18n";
import { useProjectStore } from "../store/projectStore";

export function DashboardPage() {
  const { copy } = useI18n();
  const apiBaseUrl = useProjectStore((state) => state.apiBaseUrl);
  const health = useProjectStore((state) => state.health);
  const regimens = useProjectStore((state) => state.regimens);
  const latestSimulation = useProjectStore((state) => state.latestSimulation);
  const setHealth = useProjectStore((state) => state.setHealth);
  const onboardingDone = useProjectStore((state) => state.onboardingDone);
  const completeOnboarding = useProjectStore((state) => state.completeOnboarding);

  useEffect(() => {
    getHealth(apiBaseUrl).then(setHealth).catch(() => setHealth(null));
  }, [apiBaseUrl, setHealth]);

  if (onboardingDone) {
    return <Navigate to="/simulator" replace />;
  }

  return (
    <section className="grid two-up">
      <article className="panel panel--wide landing-panel">
        <p className="eyebrow">{copy.dashboard.warningTitle}</p>
        <h2>AndroFrame</h2>
        <p className="lead-text">{copy.dashboard.intro}</p>
        <ol className="notice-list">
          {copy.dashboard.bullets.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
        <p className="muted">{copy.dashboard.consentQuestion}</p>
        <Link className="button button--inline" to="/simulator" onClick={completeOnboarding}>
          {copy.dashboard.start}
        </Link>
      </article>

      <article className="panel">
        <p className="eyebrow">Status</p>
        <h2>{copy.dashboard.backend}</h2>
        <p className={`status-pill ${health ? "status-pill--ok" : "status-pill--warn"}`}>
          {health ? `${copy.common.statusOk} · ${health.backend_version}` : copy.common.unavailable}
        </p>
      </article>

      <article className="panel">
        <p className="eyebrow">Project</p>
        <h2>{copy.dashboard.project}</h2>
        <ul className="plain-list">
          <li>
            {copy.dashboard.regimenCount}: {regimens.length}
          </li>
          <li>{latestSimulation ? copy.dashboard.simulationReady : copy.dashboard.simulationEmpty}</li>
          <li>{copy.dashboard.localOnly}</li>
        </ul>
      </article>

      <article className="panel">
        <p className="eyebrow">Workflow</p>
        <h2>{copy.dashboard.nextSteps}</h2>
        <ul className="plain-list numbered-list">
          {copy.dashboard.nextStepItems.map((item, index) => (
            <li key={item}>
              <span>{index + 1}</span>
              {item}
            </li>
          ))}
        </ul>
      </article>
    </section>
  );
}
