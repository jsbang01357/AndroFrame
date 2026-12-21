import type { ProjectEnvelope, SafetyChecklist, SimulationResponse, ValidationResponse } from "../types/api";

type ReportInput = {
  project: ProjectEnvelope["project"];
  latestSimulation: SimulationResponse | null;
  latestComparisonSimulation?: SimulationResponse | null;
  latestValidation: ValidationResponse | null;
  safetyChecklist: SafetyChecklist;
};

function escapePdfText(value: string) {
  return value.replace(/[^\x20-\x7E]/g, "?").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function formatLine(label: string, value: string | number | null | undefined) {
  return `${label}: ${value ?? "-"}`;
}

function yesNo(value: boolean | null | undefined) {
  return value ? "yes" : "no";
}

function section(title: string, rows: string[]) {
  return ["", `## ${title}`, ...rows];
}

function buildReportLines(input: ReportInput) {
  const { project, latestSimulation, latestComparisonSimulation, latestValidation, safetyChecklist } = input;
  const comparisonSummary =
    project.compare_mode && latestComparisonSimulation
      ? [
          formatLine("Peak B", latestComparisonSimulation.summary.peak.toFixed(2)),
          formatLine("Trough B", latestComparisonSimulation.summary.trough.toFixed(2)),
          formatLine("Average B", latestComparisonSimulation.summary.average.toFixed(2)),
          formatLine("Max slope B", latestComparisonSimulation.summary.max_slope.toFixed(2)),
          latestSimulation
            ? formatLine(
                "Average delta A-B",
                (latestSimulation.summary.average - latestComparisonSimulation.summary.average).toFixed(2),
              )
            : "",
        ]
      : [];

  const lines = [
    "AndroFrame v2 Alpha Report",
    `Generated: ${new Date().toISOString()}`,
    "For education and clinical conversation support only.",
    ...section("Profile", [
      formatLine("Name", project.profile.name),
      formatLine("Patient ID", project.profile.patient_id),
      formatLine("Age", project.profile.age),
      formatLine("Weight kg", project.profile.weight_kg),
      formatLine("Height cm", project.profile.height_cm),
      formatLine("Body fat percent", project.profile.body_fat_percent),
      formatLine("AST", project.profile.ast),
      formatLine("ALT", project.profile.alt),
      formatLine("First HRT date", project.profile.first_hrt_date),
    ]),
    ...section(
      "Regimens A",
      project.regimens.length > 0
        ? project.regimens.map(
            (regimen, index) =>
              `${index + 1}. ${regimen.drug_name} / ${regimen.route ?? "Unknown"} / ${regimen.dose_mg}mg every ${regimen.interval_days} day(s), offset ${regimen.offset_days}, duration ${regimen.duration_days}, cycling=${yesNo(regimen.is_cycling)}`,
          )
        : ["No regimen"],
    ),
    ...(project.compare_mode
      ? section(
          "Regimens B",
          (project.comparison_regimens ?? []).length > 0
            ? (project.comparison_regimens ?? []).map(
            (regimen, index) =>
                `${index + 1}. ${regimen.drug_name} / ${regimen.route ?? "Unknown"} / ${regimen.dose_mg}mg every ${regimen.interval_days} day(s), offset ${regimen.offset_days}, duration ${regimen.duration_days}, cycling=${yesNo(regimen.is_cycling)}`,
            )
            : ["No comparison regimen"],
        )
      : []),
    ...section("Simulation Summary A", [
      latestSimulation ? formatLine("Peak A", latestSimulation.summary.peak.toFixed(2)) : "No simulation cached",
      latestSimulation ? formatLine("Trough A", latestSimulation.summary.trough.toFixed(2)) : "",
      latestSimulation ? formatLine("Average A", latestSimulation.summary.average.toFixed(2)) : "",
      latestSimulation ? formatLine("Fluctuation A", `${latestSimulation.summary.fluctuation.toFixed(2)}%`) : "",
      latestSimulation ? formatLine("Max slope A", latestSimulation.summary.max_slope.toFixed(2)) : "",
      ...comparisonSummary,
    ]),
    ...section(
      "Lab / Calibration",
      [
        ...project.labs.map(
          (lab, index) =>
            `${index + 1}. day=${lab.day ?? "-"} date=${lab.date ?? "-"} T=${lab.t_ng_dl} ng/dL route=${lab.route ?? "-"}`,
        ),
        ...Object.entries(project.calibration_factors).map(([route, factor]) => `${route}: ${factor.toFixed(3)}x`),
      ].filter(Boolean),
    ),
    ...section("Safety Checklist", [
      formatLine("Smoker", yesNo(safetyChecklist.is_smoker)),
      formatLine("VTE history", yesNo(safetyChecklist.history_vte)),
      formatLine("Migraine", yesNo(safetyChecklist.has_migraine)),
      formatLine("Uterus/ovaries present", yesNo(safetyChecklist.has_uterus_ovaries)),
      formatLine("Recent bleeding", yesNo(safetyChecklist.recent_bleeding)),
      formatLine("Interactors", safetyChecklist.selected_interactors.join(", ") || "none"),
    ]),
    ...section("Surgery Plan", [
      formatLine("Enabled", yesNo(project.surgery_plan.enabled)),
      formatLine("Surgery type", project.surgery_plan.selected_surgery_type),
      formatLine("Anesthesia", project.surgery_plan.anesthesia_type),
      formatLine("Auto recommend", yesNo(project.surgery_plan.auto_recommend)),
      formatLine("Stop date", project.surgery_plan.stop_date),
      formatLine("Surgery date", project.surgery_plan.surgery_date),
      formatLine("Resume date", project.surgery_plan.resume_date),
      formatLine("Stop day", project.surgery_plan.stop_day),
      formatLine("Surgery day", project.surgery_plan.surgery_day),
      formatLine("Resume day", project.surgery_plan.resume_day),
      formatLine("Safe threshold ng/dL", project.surgery_plan.safe_threshold_ng_dl),
      formatLine("Graph days", project.surgery_plan.graph_days),
    ]),
    ...section("Validation", [
      latestValidation ? formatLine("Rows", latestValidation.metrics.n) : "No validation result cached",
      latestValidation ? formatLine("MAE", latestValidation.metrics.mae.toFixed(2)) : "",
      latestValidation ? formatLine("RMSE", latestValidation.metrics.rmse.toFixed(2)) : "",
      latestValidation ? formatLine("Bias", latestValidation.metrics.bias.toFixed(2)) : "",
      latestValidation
        ? formatLine("Median absolute error", latestValidation.metrics.median_absolute_error.toFixed(2))
        : "",
    ]),
    ...section("Disclaimer", [
    "This report is for education and clinical conversation support only. It is not a medical device or a prescribing instruction.",
      "Do not change dosing, stop/resume hormones, or make perioperative decisions without clinician guidance.",
    ]),
  ];

  return lines.filter((line) => line !== "");
}

function buildPdf(lines: string[]) {
  const pageHeight = 792;
  const marginTop = 742;
  const lineHeight = 14;
  const linesPerPage = 48;
  const pages = Array.from({ length: Math.max(1, Math.ceil(lines.length / linesPerPage)) }, (_, index) =>
    lines.slice(index * linesPerPage, (index + 1) * linesPerPage),
  );
  const pageObjectNumbers = pages.map((_, index) => 4 + index * 2);
  const contentObjectNumbers = pages.map((_, index) => 5 + index * 2);
  const pageObjects = pages.flatMap((pageLines, index) => {
    const stream = pageLines
      .map((line, lineIndex) => {
        const y = marginTop - lineIndex * lineHeight;
        const fontSize = line.startsWith("## ") ? 12 : lineIndex === 0 && index === 0 ? 13 : 10;
        const text = line.startsWith("## ") ? line.replace(/^## /, "") : line;
        return `BT /F1 ${fontSize} Tf 50 ${y} Td (${escapePdfText(text.slice(0, 105))}) Tj ET`;
      })
      .join("\n");
    return [
      `${pageObjectNumbers[index]} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 ${pageHeight}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjectNumbers[index]} 0 R >>\nendobj\n`,
      `${contentObjectNumbers[index]} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
    ];
  });
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectNumbers.map((number) => `${number} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`,
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ...pageObjects,
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(body.length);
    body += object;
  }
  const xrefOffset = body.length;
  body += `xref\n0 ${objects.length + 1}\n`;
  body += "0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) {
    body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return body;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function downloadFallbackPdfReport(input: ReportInput) {
  const pdf = buildPdf(buildReportLines(input));
  const blob = new Blob([pdf], { type: "application/pdf" });
  downloadBlob(blob, `androframe-report-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export async function downloadPdfReport(input: ReportInput, baseUrl = "") {
  try {
    const response = await fetch(`${baseUrl}/api/report/pdf`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project: input.project,
        latest_simulation: input.latestSimulation,
        latest_comparison_simulation: input.latestComparisonSimulation ?? null,
        latest_validation: input.latestValidation,
      }),
    });
    if (!response.ok) {
      throw new Error(await response.text());
    }
    downloadBlob(await response.blob(), `androframe-report-${new Date().toISOString().slice(0, 10)}.pdf`);
  } catch {
    downloadFallbackPdfReport(input);
  }
}
