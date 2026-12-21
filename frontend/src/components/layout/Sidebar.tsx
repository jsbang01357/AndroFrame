import { useEffect } from "react";

import { getDrugs } from "../../api/client";
import { ROUTE_OPTIONS, useI18n, type Language } from "../../i18n";
import { useProjectStore } from "../../store/projectStore";
import type { RouteType, UnitType } from "../../types/api";

export function Sidebar() {
  const { copy, language, routeLabel, setLanguage } = useI18n();
  const apiBaseUrl = useProjectStore((state) => state.apiBaseUrl);
  const drugCatalog = useProjectStore((state) => state.drugCatalog);
  const setDrugCatalog = useProjectStore((state) => state.setDrugCatalog);
  const profile = useProjectStore((state) => state.profile);
  const setProfileField = useProjectStore((state) => state.setProfileField);
  const regimens = useProjectStore((state) => state.regimens);
  const compareMode = useProjectStore((state) => state.compareMode);
  const comparisonRegimens = useProjectStore((state) => state.comparisonRegimens);
  const setCompareMode = useProjectStore((state) => state.setCompareMode);
  const addRegimen = useProjectStore((state) => state.addRegimen);
  const updateRegimen = useProjectStore((state) => state.updateRegimen);
  const addComparisonRegimen = useProjectStore((state) => state.addComparisonRegimen);
  const updateComparisonRegimen = useProjectStore((state) => state.updateComparisonRegimen);
  const cloneRegimensToComparison = useProjectStore((state) => state.cloneRegimensToComparison);
  const applyStarterPreset = useProjectStore((state) => state.applyStarterPreset);
  const safetyChecklist = useProjectStore((state) => state.safetyChecklist);
  const setSafetyField = useProjectStore((state) => state.setSafetyField);
  const settings = useProjectStore((state) => state.settings);
  const setSettingsField = useProjectStore((state) => state.setSettingsField);
  const primaryRegimen = regimens[0];
  const comparisonPrimaryRegimen = comparisonRegimens[0];
  const bmi =
    profile.height_cm > 0 ? profile.weight_kg / ((profile.height_cm / 100) ** 2) : 0;

  useEffect(() => {
    if (drugCatalog.length > 0) {
      return;
    }
    getDrugs(apiBaseUrl).then(setDrugCatalog).catch(() => undefined);
  }, [apiBaseUrl, drugCatalog.length, setDrugCatalog]);

  return (
    <aside className="sidebar">
      <div className="brand-block">
        <div className="brand-title">
          <span className="brand-mark" aria-hidden="true">
            🧬
          </span>
          <h2>AndroFrame</h2>
        </div>
        <p>{copy.layout.brandKicker}</p>
        <span className="status-pill status-pill--soft">{copy.layout.alpha}</span>
      </div>

      <div className="variable-panel">
        <div className="variable-panel__header">
          <p className="eyebrow">{copy.layout.variablePanel}</p>
          <div className="segmented-control segmented-control--compact" role="group" aria-label={copy.common.language}>
            <button className={language === "KO" ? "is-active" : ""} onClick={() => setLanguage("KO")}>
              {copy.common.ko}
            </button>
            <button className={language === "EN" ? "is-active" : ""} onClick={() => setLanguage("EN")}>
              {copy.common.en}
            </button>
          </div>
        </div>

        <section className="variable-group">
          <h3>{copy.layout.patientVariables}</h3>
          <div className="compact-grid">
            <label>
              {copy.simulator.patientName}
              <input
                value={profile.name ?? ""}
                onChange={(event) => setProfileField("name", event.target.value)}
              />
            </label>
            <label>
              {copy.simulator.patientId}
              <input
                value={profile.patient_id ?? ""}
                onChange={(event) => setProfileField("patient_id", event.target.value)}
              />
            </label>
          </div>
        </section>

        <section className="variable-group">
          <h3>{copy.layout.profileVariables}</h3>
          <div className="compact-grid">
            <label>
              {copy.simulator.age}
              <input type="number" value={profile.age} onChange={(event) => setProfileField("age", Number(event.target.value))} />
            </label>
            <label>
              {copy.simulator.weight}
              <input type="number" value={profile.weight_kg} onChange={(event) => setProfileField("weight_kg", Number(event.target.value))} />
            </label>
            <label>
              {copy.simulator.height}
              <input type="number" value={profile.height_cm} onChange={(event) => setProfileField("height_cm", Number(event.target.value))} />
            </label>
            <label>
              {copy.simulator.bodyFat}
              <input
                type="number"
                value={profile.body_fat_percent ?? 22}
                onChange={(event) => setProfileField("body_fat_percent", Number(event.target.value))}
              />
            </label>
            <label>
              AST
              <input
                type="number"
                value={profile.ast ?? 20}
                onChange={(event) => setProfileField("ast", Number(event.target.value))}
              />
            </label>
            <label>
              ALT
              <input
                type="number"
                value={profile.alt ?? 20}
                onChange={(event) => setProfileField("alt", Number(event.target.value))}
              />
            </label>
            <label className="compact-grid__wide">
              {copy.simulator.firstHrtDate}
              <input
                type="date"
                value={profile.first_hrt_date ?? ""}
                onChange={(event) => setProfileField("first_hrt_date", event.target.value || null)}
              />
            </label>
          </div>
          <p className="variable-note">
            {copy.simulator.bmi}: <strong>{Number.isFinite(bmi) ? bmi.toFixed(1) : "-"}</strong>
          </p>
        </section>

        <section className="variable-group">
          <div className="variable-group__title">
            <h3>{copy.layout.starterSet}</h3>
          </div>
          <div className="sidebar-button-grid">
            <button className="button button--ghost button--compact" onClick={() => applyStarterPreset("gel")}>
              {copy.layout.gelStarter}
            </button>
            <button className="button button--ghost button--compact" onClick={() => applyStarterPreset("injection")}>
              {copy.layout.injectionStarter}
            </button>
          </div>
        </section>

        <section className="variable-group">
          <div className="variable-group__title">
            <h3>{copy.layout.protocolVariables}</h3>
            {regimens.length > 1 ? <span>{regimens.length - 1} {copy.layout.extraRegimens}</span> : null}
          </div>
          {primaryRegimen ? (
            <div className="stack">
              <label>
                {copy.simulator.drug}
                <select
                  value={primaryRegimen.drug_name}
                  onChange={(event) => {
                    const selected = drugCatalog.find((drug) => drug.name === event.target.value);
                    updateRegimen(0, {
                      drug_name: event.target.value,
                      route: selected?.route ?? primaryRegimen.route,
                      dose_mg: selected?.default_dose_mg ?? primaryRegimen.dose_mg,
                    });
                  }}
                >
                  {(drugCatalog.length > 0 ? drugCatalog : [{ name: primaryRegimen.drug_name }]).map((drug) => (
                    <option key={drug.name} value={drug.name}>
                      {drug.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="compact-grid">
                <label>
                  {copy.simulator.route}
                  <select
                    value={primaryRegimen.route ?? "Injection"}
                    onChange={(event) => updateRegimen(0, { route: event.target.value as RouteType })}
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
                    value={primaryRegimen.dose_mg}
                    onChange={(event) => updateRegimen(0, { dose_mg: Number(event.target.value) })}
                  />
                </label>
                <label>
                  {copy.simulator.interval}
                  <input
                    type="number"
                    value={primaryRegimen.interval_days}
                    onChange={(event) => updateRegimen(0, { interval_days: Number(event.target.value) })}
                  />
                </label>
                <label>
                  {copy.simulator.offset}
                  <input
                    type="number"
                    value={primaryRegimen.offset_days}
                    onChange={(event) => updateRegimen(0, { offset_days: Number(event.target.value) })}
                  />
                </label>
                <label>
                  {copy.simulator.duration}
                  <input
                    type="number"
                    value={primaryRegimen.duration_days}
                    onChange={(event) => updateRegimen(0, { duration_days: Number(event.target.value) })}
                  />
                </label>
                <label className="checkbox-row compact-grid__wide">
                  <input
                    type="checkbox"
                    checked={primaryRegimen.is_cycling}
                    onChange={(event) => updateRegimen(0, { is_cycling: event.target.checked })}
                  />
                  {copy.simulator.cycling}
                </label>
              </div>
            </div>
          ) : (
            <button className="button button--inline" onClick={addRegimen}>
              {copy.simulator.addRegimen}
            </button>
          )}
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={compareMode}
              onChange={(event) => setCompareMode(event.target.checked)}
            />
            {copy.layout.compareMode}
          </label>
        </section>

        {compareMode ? (
          <section className="variable-group">
            <div className="variable-group__title">
              <h3>{copy.layout.comparisonVariables}</h3>
              {comparisonRegimens.length > 1 ? <span>{comparisonRegimens.length - 1} {copy.layout.extraRegimens}</span> : null}
            </div>
            <button className="button button--ghost button--compact" onClick={cloneRegimensToComparison}>
              {copy.layout.cloneAToB}
            </button>
            {comparisonPrimaryRegimen ? (
              <div className="stack">
                <label>
                  {copy.simulator.drug}
                  <select
                    value={comparisonPrimaryRegimen.drug_name}
                    onChange={(event) => {
                      const selected = drugCatalog.find((drug) => drug.name === event.target.value);
                      updateComparisonRegimen(0, {
                        drug_name: event.target.value,
                        route: selected?.route ?? comparisonPrimaryRegimen.route,
                        dose_mg: selected?.default_dose_mg ?? comparisonPrimaryRegimen.dose_mg,
                      });
                    }}
                  >
                    {(drugCatalog.length > 0 ? drugCatalog : [{ name: comparisonPrimaryRegimen.drug_name }]).map((drug) => (
                      <option key={drug.name} value={drug.name}>
                        {drug.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="compact-grid">
                  <label>
                    {copy.simulator.route}
                    <select
                      value={comparisonPrimaryRegimen.route ?? "Injection"}
                      onChange={(event) => updateComparisonRegimen(0, { route: event.target.value as RouteType })}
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
                      value={comparisonPrimaryRegimen.dose_mg}
                      onChange={(event) => updateComparisonRegimen(0, { dose_mg: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    {copy.simulator.interval}
                    <input
                      type="number"
                      value={comparisonPrimaryRegimen.interval_days}
                      onChange={(event) => updateComparisonRegimen(0, { interval_days: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    {copy.simulator.offset}
                    <input
                      type="number"
                      value={comparisonPrimaryRegimen.offset_days}
                      onChange={(event) => updateComparisonRegimen(0, { offset_days: Number(event.target.value) })}
                    />
                  </label>
                  <label>
                    {copy.simulator.duration}
                    <input
                      type="number"
                      value={comparisonPrimaryRegimen.duration_days}
                      onChange={(event) => updateComparisonRegimen(0, { duration_days: Number(event.target.value) })}
                    />
                  </label>
                  <label className="checkbox-row compact-grid__wide">
                    <input
                      type="checkbox"
                      checked={comparisonPrimaryRegimen.is_cycling}
                      onChange={(event) => updateComparisonRegimen(0, { is_cycling: event.target.checked })}
                    />
                    {copy.simulator.cycling}
                  </label>
                </div>
              </div>
            ) : (
              <button className="button button--inline" onClick={addComparisonRegimen}>
                {copy.simulator.addComparisonRegimen}
              </button>
            )}
          </section>
        ) : null}

        <section className="variable-group">
          <h3>{copy.layout.riskVariables}</h3>
          <div className="compact-grid">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={safetyChecklist.is_smoker}
                onChange={(event) => setSafetyField("is_smoker", event.target.checked)}
              />
              {copy.safety.checks.smoker}
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={safetyChecklist.history_vte}
                onChange={(event) => setSafetyField("history_vte", event.target.checked)}
              />
              {copy.safety.checks.vte}
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={safetyChecklist.has_migraine}
                onChange={(event) => setSafetyField("has_migraine", event.target.checked)}
              />
              {copy.safety.checks.migraine}
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={safetyChecklist.has_uterus_ovaries}
                onChange={(event) => setSafetyField("has_uterus_ovaries", event.target.checked)}
              />
              {copy.safety.checks.uterusOvaries}
            </label>
            {safetyChecklist.has_uterus_ovaries ? (
              <label className="checkbox-row compact-grid__wide">
                <input
                  type="checkbox"
                  checked={safetyChecklist.recent_bleeding}
                  onChange={(event) => setSafetyField("recent_bleeding", event.target.checked)}
                />
                {copy.safety.checks.recentBleeding}
              </label>
            ) : null}
          </div>
          <label>
            {copy.safety.interactorTitle}
            <select
              multiple
              value={safetyChecklist.selected_interactors}
              onChange={(event) =>
                setSafetyField(
                  "selected_interactors",
                  Array.from(event.currentTarget.selectedOptions).map((option) => option.value),
                )
              }
            >
              {copy.safety.interactors.map(([option, label]) => (
                <option key={option} value={option}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <p className="variable-note">{copy.safety.interactorCaption}</p>
        </section>

        <section className="variable-group">
          <h3>{copy.layout.runVariables}</h3>
          <div className="compact-grid">
            <label>
              {copy.simulator.days}
              <input
                type="number"
                min={1}
                max={365}
                value={settings.default_simulation_days}
                onChange={(event) => setSettingsField("default_simulation_days", Number(event.target.value))}
              />
            </label>
            <label>
              {copy.simulator.resolution}
              <input
                type="number"
                min={2}
                max={240}
                value={settings.default_resolution}
                onChange={(event) => setSettingsField("default_resolution", Number(event.target.value))}
              />
            </label>
            <label>
              {copy.simulator.unit}
              <select
                value={settings.default_unit}
                onChange={(event) => setSettingsField("default_unit", event.target.value as UnitType)}
              >
                <option value="ng/dL">ng/dL</option>
                <option value="nmol/L">nmol/L</option>
              </select>
            </label>
            <label>
              {copy.common.language}
              <select value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
                <option value="KO">KO</option>
                <option value="EN">EN</option>
              </select>
            </label>
          </div>
        </section>
      </div>
    </aside>
  );
}
