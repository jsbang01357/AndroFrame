import type { ProjectEnvelope, SafetyChecklist, SimulationResponse, ValidationResponse } from "../types/api";

type ReportHtmlInput = {
  project: ProjectEnvelope["project"];
  latestSimulation: SimulationResponse | null;
  latestComparisonSimulation?: SimulationResponse | null;
  latestValidation: ValidationResponse | null;
  safetyChecklist: SafetyChecklist;
};

const LABELS = {
  KO: {
    title: "AndroFrame 리포트",
    generated: "생성일",
    disclaimer: "교육 및 진료 상담 보조용 자료입니다. 처방 변경, 수술 전후 중단/재개 결정은 반드시 의료진과 상의하세요.",
    profile: "프로필",
    regimens: "약물 스케줄",
    comparisonRegimens: "비교 스케줄",
    simulation: "시뮬레이션 요약",
    graph: "농도 그래프",
    labs: "검사/보정",
    safety: "안전 체크",
    surgery: "수술 계획",
    validation: "검증",
    noData: "데이터 없음",
    yes: "예",
    no: "아니오",
  },
  EN: {
    title: "AndroFrame Report",
    generated: "Generated",
    disclaimer:
      "For education and clinical conversation support only. Dosing changes and perioperative pause/resume decisions must be reviewed with a clinician.",
    profile: "Profile",
    regimens: "Regimens",
    comparisonRegimens: "Comparison regimens",
    simulation: "Simulation summary",
    graph: "Concentration graph",
    labs: "Labs / calibration",
    safety: "Safety checklist",
    surgery: "Surgery plan",
    validation: "Validation",
    noData: "No data",
    yes: "yes",
    no: "no",
  },
} as const;

type ReportLabels = (typeof LABELS)[keyof typeof LABELS];

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function yesNo(value: boolean | null | undefined, labels: ReportLabels) {
  return value ? labels.yes : labels.no;
}

function table(rows: Array<[string, unknown]>) {
  return `<table>${rows
    .map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value ?? "-")}</td></tr>`)
    .join("")}</table>`;
}

function section(title: string, body: string) {
  return `<section><h2>${escapeHtml(title)}</h2>${body}</section>`;
}

function regimenRows(project: ProjectEnvelope["project"], labels: ReportLabels, comparison = false) {
  const regimens = comparison ? project.comparison_regimens ?? [] : project.regimens;
  if (regimens.length === 0) {
    return `<p class="muted">${labels.noData}</p>`;
  }
  return `<div class="cards">${regimens
    .map(
      (regimen, index) => `
        <article class="mini-card">
          <strong>${index + 1}. ${escapeHtml(regimen.drug_name)}</strong>
          ${table([
            ["Route", regimen.route ?? "-"],
            ["Dose", `${regimen.dose_mg} mg`],
            ["Interval", `${regimen.interval_days} day(s)`],
            ["Offset", `${regimen.offset_days} day(s)`],
            ["Duration", `${regimen.duration_days} day(s)`],
            ["Cycling", yesNo(regimen.is_cycling, labels)],
          ])}
        </article>
      `,
    )
    .join("")}</div>`;
}

function metricTable(simulation: SimulationResponse | null, title: string, labels: ReportLabels) {
  if (!simulation) {
    return `<article class="mini-card"><strong>${escapeHtml(title)}</strong><p class="muted">${labels.noData}</p></article>`;
  }
  return `<article class="mini-card">
    <strong>${escapeHtml(title)}</strong>
    ${table([
      ["Peak", simulation.summary.peak.toFixed(2)],
      ["Trough", simulation.summary.trough.toFixed(2)],
      ["Average", simulation.summary.average.toFixed(2)],
      ["Fluctuation", `${simulation.summary.fluctuation.toFixed(2)}%`],
      ["Max slope", simulation.summary.max_slope.toFixed(2)],
    ])}
  </article>`;
}

function polylinePoints(values: Array<[number, number]>, width: number, height: number, maxX: number, maxY: number) {
  if (values.length === 0) {
    return "";
  }
  const chartLeft = 46;
  const chartTop = 18;
  const chartWidth = width - 68;
  const chartHeight = height - 54;
  return values
    .map(([xValue, yValue]) => {
      const x = chartLeft + (xValue / Math.max(maxX, 1)) * chartWidth;
      const y = chartTop + chartHeight - (yValue / Math.max(maxY, 1)) * chartHeight;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function simulationSvg(input: ReportHtmlInput, labels: ReportLabels) {
  const primary = input.latestSimulation;
  const comparison = input.latestComparisonSimulation;
  if (!primary) {
    return `<p class="muted">${labels.noData}</p>`;
  }
  const width = 760;
  const height = 280;
  const primaryValues = primary.t_days.map((day, index) => [day, primary.concentration_ng_dl[index] ?? 0] as [number, number]);
  const comparisonValues =
    comparison?.t_days.map((day, index) => [day, comparison.concentration_ng_dl[index] ?? 0] as [number, number]) ?? [];
  const maxX = Math.max(...primaryValues.map(([day]) => day), ...comparisonValues.map(([day]) => day), 1);
  const maxY = Math.max(...primaryValues.map(([, value]) => value), ...comparisonValues.map(([, value]) => value), 50);
  const markers = input.project.surgery_plan.enabled
    ? [
        ["Stop", input.project.surgery_plan.stop_day, "#f59e0b"],
        ["Surgery", input.project.surgery_plan.surgery_day, "#ef4444"],
        ["Resume", input.project.surgery_plan.resume_day, "#10b981"],
      ]
    : [];
  const chartLeft = 46;
  const chartTop = 18;
  const chartWidth = width - 68;
  const chartHeight = height - 54;
  const markerLines = markers
    .map(([label, day, color]) => {
      if (typeof day !== "number" || day < 0 || day > maxX) {
        return "";
      }
      const x = chartLeft + (day / Math.max(maxX, 1)) * chartWidth;
      return `<line x1="${x.toFixed(1)}" y1="${chartTop}" x2="${x.toFixed(1)}" y2="${chartTop + chartHeight}" stroke="${color}" stroke-dasharray="5 5" />
        <text x="${(x + 4).toFixed(1)}" y="${chartTop + 14}" fill="${color}" font-size="11">${escapeHtml(label)}</text>`;
    })
    .join("");

  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(labels.graph)}">
    <rect width="${width}" height="${height}" rx="14" fill="#fff7fb" />
    <line x1="${chartLeft}" y1="${chartTop + chartHeight}" x2="${chartLeft + chartWidth}" y2="${chartTop + chartHeight}" stroke="#80546a" />
    <line x1="${chartLeft}" y1="${chartTop}" x2="${chartLeft}" y2="${chartTop + chartHeight}" stroke="#80546a" />
    <text x="${chartLeft}" y="${height - 12}" fill="#80546a" font-size="11">0</text>
    <text x="${chartLeft + chartWidth - 34}" y="${height - 12}" fill="#80546a" font-size="11">${maxX.toFixed(0)}d</text>
    <text x="8" y="${chartTop + 10}" fill="#80546a" font-size="11">${maxY.toFixed(0)}</text>
    ${markerLines}
    <polyline fill="none" stroke="#d63384" stroke-width="3" points="${polylinePoints(primaryValues, width, height, maxX, maxY)}" />
    ${
      comparisonValues.length > 0
        ? `<polyline fill="none" stroke="#0f9f78" stroke-width="2.5" points="${polylinePoints(
            comparisonValues,
            width,
            height,
            maxX,
            maxY,
          )}" />`
        : ""
    }
    <circle cx="${width - 132}" cy="28" r="5" fill="#d63384" /><text x="${width - 120}" y="32" fill="#4a1230" font-size="12">A</text>
    ${
      comparisonValues.length > 0
        ? `<circle cx="${width - 92}" cy="28" r="5" fill="#0f9f78" /><text x="${width - 80}" y="32" fill="#4a1230" font-size="12">B</text>`
        : ""
    }
  </svg>`;
}

function buildHtmlReport(input: ReportHtmlInput) {
  const isKorean = input.project.settings.language !== "EN";
  const labels = isKorean ? LABELS.KO : LABELS.EN;
  const project = input.project;
  const safety = input.safetyChecklist;
  const validation = input.latestValidation;
  const safetyRows: Array<[string, unknown]> = [
    ["Smoker", yesNo(safety.is_smoker, labels)],
    ["VTE history", yesNo(safety.history_vte, labels)],
    ["Migraine", yesNo(safety.has_migraine, labels)],
    ["Uterus/ovaries present", yesNo(safety.has_uterus_ovaries, labels)],
    ["Recent bleeding", yesNo(safety.recent_bleeding, labels)],
    ["Interactors", safety.selected_interactors.join(", ") || "-"],
  ];

  return `<!doctype html>
<html lang="${isKorean ? "ko" : "en"}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(labels.title)}</title>
  <style>
    :root { color: #361427; background: #fff7fb; font-family: "Apple SD Gothic Neo", -apple-system, BlinkMacSystemFont, "Avenir Next", "Pretendard", "Segoe UI", sans-serif; }
    body { margin: 0; color: #361427; background: #fff7fb; }
    main { max-width: 920px; margin: 0 auto; padding: 36px 24px 52px; }
    header { border-bottom: 2px solid #ffd6e9; margin-bottom: 24px; padding-bottom: 18px; }
    h1 { margin: 0 0 8px; font-size: 34px; }
    h2 { break-after: avoid; margin: 28px 0 12px; color: #a71963; font-size: 20px; }
    p { line-height: 1.55; }
    .muted { color: #80546a; }
    .notice { border: 1px solid #ffd6e9; border-radius: 10px; background: white; padding: 14px 16px; }
    table { width: 100%; border-collapse: collapse; overflow: hidden; border: 1px solid #ffd6e9; border-radius: 10px; background: white; }
    th, td { border-bottom: 1px solid #ffe6f1; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { width: 34%; color: #80546a; font-weight: 700; }
    tr:last-child th, tr:last-child td { border-bottom: 0; }
    .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
    .mini-card { break-inside: avoid; border: 1px solid #ffd6e9; border-radius: 12px; background: white; padding: 14px; }
    .mini-card strong { display: block; margin-bottom: 10px; color: #4a1230; }
    svg { display: block; width: 100%; height: auto; border: 1px solid #ffd6e9; border-radius: 16px; background: white; }
    @media print {
      body, :root { background: white; }
      main { max-width: none; padding: 12mm; }
      .notice, .mini-card, table, svg { box-shadow: none; }
      h2 { page-break-after: avoid; }
    }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>${escapeHtml(labels.title)}</h1>
      <p class="muted">${escapeHtml(labels.generated)}: ${escapeHtml(new Date().toISOString())}</p>
      <p class="notice">${escapeHtml(labels.disclaimer)}</p>
    </header>
    ${section(
      labels.profile,
      table([
        ["Name", project.profile.name],
        ["Patient ID", project.profile.patient_id],
        ["Age", project.profile.age],
        ["Weight", `${project.profile.weight_kg} kg`],
        ["Height", `${project.profile.height_cm} cm`],
        ["Body fat", project.profile.body_fat_percent == null ? "-" : `${project.profile.body_fat_percent}%`],
        ["AST", project.profile.ast],
        ["ALT", project.profile.alt],
        ["First HRT date", project.profile.first_hrt_date],
      ]),
    )}
    ${section(labels.regimens, regimenRows(project, labels))}
    ${project.compare_mode ? section(labels.comparisonRegimens, regimenRows(project, labels, true)) : ""}
    ${section(
      labels.simulation,
      `<div class="cards">${metricTable(input.latestSimulation, "Scenario A", labels)}${
        project.compare_mode ? metricTable(input.latestComparisonSimulation ?? null, "Scenario B", labels) : ""
      }</div>`,
    )}
    ${section(labels.graph, simulationSvg(input, labels))}
    ${section(
      labels.labs,
      table([
        ["Lab rows", project.labs.length],
        ["Calibration", Object.entries(project.calibration_factors).map(([route, factor]) => `${route}: ${factor.toFixed(3)}x`).join(", ") || "-"],
      ]),
    )}
    ${section(labels.safety, table(safetyRows))}
    ${section(
      labels.surgery,
      table([
        ["Enabled", yesNo(project.surgery_plan.enabled, labels)],
        ["Surgery type", project.surgery_plan.selected_surgery_type],
        ["Anesthesia", project.surgery_plan.anesthesia_type],
        ["Stop", project.surgery_plan.stop_date ?? project.surgery_plan.stop_day],
        ["Surgery", project.surgery_plan.surgery_date ?? project.surgery_plan.surgery_day],
        ["Resume", project.surgery_plan.resume_date ?? project.surgery_plan.resume_day],
        ["Safe threshold", project.surgery_plan.safe_threshold_ng_dl == null ? "-" : `${project.surgery_plan.safe_threshold_ng_dl} ng/dL`],
      ]),
    )}
    ${section(
      labels.validation,
      validation
        ? table([
            ["Rows", validation.metrics.n],
            ["MAE", validation.metrics.mae.toFixed(2)],
            ["RMSE", validation.metrics.rmse.toFixed(2)],
            ["Bias", validation.metrics.bias.toFixed(2)],
            ["Median absolute error", validation.metrics.median_absolute_error.toFixed(2)],
          ])
        : `<p class="muted">${labels.noData}</p>`,
    )}
  </main>
</body>
</html>`;
}

export function downloadHtmlReport(input: ReportHtmlInput) {
  const html = buildHtmlReport(input);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `androframe-report-${new Date().toISOString().slice(0, 10)}.html`;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Open the report in a new window and raise the print dialog, which is how the
 * app produces a PDF now: the browser renders Korean text and page breaks
 * correctly, and no font has to be shipped to the client.
 */
export function printHtmlReport(input: ReportHtmlInput): boolean {
  const html = buildHtmlReport(input);
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    // Pop-up blocked — fall back to downloading the file.
    downloadHtmlReport(input);
    return false;
  }

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();

  const triggerPrint = () => {
    printWindow.focus();
    printWindow.print();
  };

  if (printWindow.document.readyState === "complete") {
    triggerPrint();
  } else {
    printWindow.addEventListener("load", triggerPrint, { once: true });
  }
  return true;
}
