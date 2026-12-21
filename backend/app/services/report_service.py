from __future__ import annotations

from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from typing import Iterable

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from app.schemas.project import ProjectPayload
from app.schemas.report import ReportPdfRequest
from app.schemas.simulation import SimulationResponse

FONT_NAME = "NanumGothic"
FALLBACK_FONT = "Helvetica"
ROOT_DIR = Path(__file__).resolve().parents[3]
APP_DIR = Path(__file__).resolve().parents[1]


def _font_candidates() -> list[Path]:
    return [
        APP_DIR / "assets" / "NanumGothic.ttf",
        ROOT_DIR / "legacy" / "streamlit" / "NanumGothic.ttf",
        Path.home() / "Library" / "Fonts" / "NanumGothic.ttf",
        Path("/System/Library/Fonts/Supplemental/AppleGothic.ttf"),
    ]


def _register_font() -> str:
    if FONT_NAME in pdfmetrics.getRegisteredFontNames():
        return FONT_NAME
    for path in _font_candidates():
        if not path.exists():
            continue
        try:
            pdfmetrics.registerFont(TTFont(FONT_NAME, str(path)))
            return FONT_NAME
        except (OSError, ValueError):
            continue
    return FALLBACK_FONT


def _safe_text(value: object) -> str:
    if value is None:
        return "-"
    return str(value)


def _yes_no(value: bool) -> str:
    return "yes" if value else "no"


class ReportPdf:
    def __init__(self) -> None:
        self.buffer = BytesIO()
        self.canvas = canvas.Canvas(self.buffer, pagesize=A4)
        self.width, self.height = A4
        self.font = _register_font()
        self.margin_x = 16 * mm
        self.top_y = self.height - 18 * mm
        self.bottom_y = 17 * mm
        self.current_y = self.top_y
        self.primary = colors.HexColor("#d63384")
        self.secondary = colors.HexColor("#0f9f78")
        self.text = colors.HexColor("#361427")
        self.muted = colors.HexColor("#80546a")
        self.line = colors.HexColor("#ffd6e9")

    def finish(self) -> bytes:
        self._footer()
        self.canvas.save()
        return self.buffer.getvalue()

    def _footer(self) -> None:
        self.canvas.setStrokeColor(self.line)
        self.canvas.setLineWidth(0.6)
        y = self.bottom_y - 4 * mm
        self.canvas.line(self.margin_x, y + 4 * mm, self.width - self.margin_x, y + 4 * mm)
        self.canvas.setFillColor(self.muted)
        self.canvas.setFont(self.font, 8)
        self.canvas.drawString(self.margin_x, y, "AndroFrame")
        self.canvas.drawRightString(self.width - self.margin_x, y, f"Page {self.canvas.getPageNumber()}")

    def _new_page(self) -> None:
        self._footer()
        self.canvas.showPage()
        self.current_y = self.top_y

    def _ensure(self, height: float) -> None:
        if self.current_y - height < self.bottom_y:
            self._new_page()

    def _wrap(self, text: object, font_size: int = 9, max_width: float | None = None) -> list[str]:
        width = max_width or (self.width - (2 * self.margin_x))
        lines: list[str] = []
        for raw in _safe_text(text).splitlines() or [""]:
            words = raw.split(" ")
            current = ""
            for word in words:
                candidate = word if not current else f"{current} {word}"
                if pdfmetrics.stringWidth(candidate, self.font, font_size) <= width:
                    current = candidate
                    continue
                if current:
                    lines.append(current)
                current = word
                while pdfmetrics.stringWidth(current, self.font, font_size) > width and len(current) > 1:
                    cut = max(1, int(len(current) * width / max(pdfmetrics.stringWidth(current, self.font, font_size), 1)))
                    lines.append(current[:cut])
                    current = current[cut:]
            lines.append(current)
        return lines

    def header(self, request: ReportPdfRequest) -> None:
        project = request.project
        self.canvas.setFillColor(self.primary)
        self.canvas.roundRect(self.margin_x, self.current_y - 12 * mm, 12 * mm, 12 * mm, 2 * mm, stroke=0, fill=1)
        self.canvas.setFillColor(colors.white)
        self.canvas.setFont(self.font, 12)
        self.canvas.drawCentredString(self.margin_x + 6 * mm, self.current_y - 8 * mm, "EF")
        self.canvas.setFillColor(self.text)
        self.canvas.setFont(self.font, 19)
        title = "AndroFrame Report" if project.settings.language == "EN" else "AndroFrame 리포트"
        self.canvas.drawString(self.margin_x + 16 * mm, self.current_y - 2 * mm, title)
        self.canvas.setFillColor(self.muted)
        self.canvas.setFont(self.font, 9)
        self.canvas.drawString(
            self.margin_x + 16 * mm,
            self.current_y - 8 * mm,
            f"Generated: {datetime.now(timezone.utc).isoformat(timespec='seconds')}",
        )
        self.current_y -= 20 * mm
        self.card(
            "Notice",
            [
                "For education and clinical conversation support only.",
                "Do not change dosing or perioperative hormone plans without clinician guidance.",
            ],
        )

    def section_title(self, title: str) -> None:
        self._ensure(11 * mm)
        self.current_y -= 2 * mm
        self.canvas.setFillColor(self.primary)
        self.canvas.setFont(self.font, 13)
        self.canvas.drawString(self.margin_x, self.current_y, title)
        self.current_y -= 6 * mm

    def card(self, title: str, lines: Iterable[object]) -> None:
        rows: list[str] = []
        for line in lines:
            rows.extend(self._wrap(line, font_size=8, max_width=self.width - 2 * self.margin_x - 8 * mm))
        rows = rows or ["-"]
        line_height = 4.7 * mm
        height = 9 * mm + len(rows) * line_height
        self._ensure(height + 3 * mm)
        x = self.margin_x
        y = self.current_y - height
        self.canvas.setFillColor(colors.white)
        self.canvas.setStrokeColor(self.line)
        self.canvas.roundRect(x, y, self.width - 2 * self.margin_x, height, 2.5 * mm, stroke=1, fill=1)
        self.canvas.setFillColor(self.primary)
        self.canvas.setFont(self.font, 9)
        self.canvas.drawString(x + 4 * mm, self.current_y - 5 * mm, title)
        self.canvas.setFillColor(self.text)
        self.canvas.setFont(self.font, 8)
        cursor = self.current_y - 10 * mm
        for row in rows:
            self.canvas.drawString(x + 4 * mm, cursor, row)
            cursor -= line_height
        self.current_y = y - 4 * mm

    def profile(self, project: ProjectPayload) -> None:
        profile = project.profile
        self.section_title("Profile")
        self.card(
            "Patient",
            [
                f"Name: {_safe_text(profile.name)}",
                f"Patient ID: {_safe_text(profile.patient_id)}",
                f"Age: {profile.age} / Weight: {profile.weight_kg} kg / Height: {profile.height_cm} cm",
                f"Body fat: {_safe_text(profile.body_fat_percent)}% / AST: {_safe_text(profile.ast)} / ALT: {_safe_text(profile.alt)}",
                f"First HRT date: {_safe_text(profile.first_hrt_date)}",
            ],
        )

    def regimens(self, project: ProjectPayload) -> None:
        self.section_title("Regimens")
        self.card("Scenario A", [self._regimen_line(index, regimen) for index, regimen in enumerate(project.regimens, 1)] or ["No regimen"])
        if project.compare_mode:
            self.card(
                "Scenario B",
                [self._regimen_line(index, regimen) for index, regimen in enumerate(project.comparison_regimens, 1)]
                or ["No comparison regimen"],
            )

    def _regimen_line(self, index: int, regimen: object) -> str:
        return (
            f"{index}. {regimen.drug_name} / {regimen.route or '-'} / {regimen.dose_mg:g} mg "
            f"every {regimen.interval_days:g} day(s), offset {regimen.offset_days:g}, "
            f"duration {regimen.duration_days:g}, cycling={_yes_no(regimen.is_cycling)}"
        )

    def simulation_summary(self, request: ReportPdfRequest) -> None:
        self.section_title("Simulation")
        lines = self._summary_lines("A", request.latest_simulation)
        if request.project.compare_mode:
            lines.extend(self._summary_lines("B", request.latest_comparison_simulation))
            if request.latest_simulation and request.latest_comparison_simulation:
                delta = request.latest_simulation.summary.average - request.latest_comparison_simulation.summary.average
                lines.append(f"Average delta A-B: {delta:.2f}")
        self.card("Key metrics", lines or ["No simulation cached"])
        self.chart(request.latest_simulation, request.latest_comparison_simulation if request.project.compare_mode else None, request.project)

    def _summary_lines(self, label: str, simulation: SimulationResponse | None) -> list[str]:
        if not simulation:
            return [f"Scenario {label}: no cached simulation"]
        summary = simulation.summary
        return [
            f"Scenario {label} peak: {summary.peak:.2f}",
            f"Scenario {label} trough: {summary.trough:.2f}",
            f"Scenario {label} average: {summary.average:.2f}",
            f"Scenario {label} fluctuation: {summary.fluctuation:.2f}%",
            f"Scenario {label} max slope: {summary.max_slope:.2f}",
        ]

    def chart(
        self,
        primary: SimulationResponse | None,
        comparison: SimulationResponse | None,
        project: ProjectPayload,
    ) -> None:
        if not primary:
            return
        self._ensure(70 * mm)
        x = self.margin_x
        y = self.current_y - 67 * mm
        w = self.width - 2 * self.margin_x
        h = 61 * mm
        plot_x = x + 12 * mm
        plot_y = y + 10 * mm
        plot_w = w - 20 * mm
        plot_h = h - 18 * mm
        primary_points = list(zip(primary.t_days, primary.concentration_ng_dl, strict=False))
        comparison_points = list(zip(comparison.t_days, comparison.concentration_ng_dl, strict=False)) if comparison else []
        max_x = max([point[0] for point in primary_points + comparison_points] or [1])
        max_y = max([point[1] for point in primary_points + comparison_points] or [50])

        self.canvas.setFillColor(colors.white)
        self.canvas.setStrokeColor(self.line)
        self.canvas.roundRect(x, y, w, h, 2.5 * mm, stroke=1, fill=1)
        self.canvas.setFillColor(self.primary)
        self.canvas.setFont(self.font, 8)
        self.canvas.drawString(x + 4 * mm, y + h - 6 * mm, "Concentration graph")
        self.canvas.setFillColor(self.text)
        self.canvas.drawRightString(x + w - 23 * mm, y + h - 6 * mm, "A")
        self.canvas.setFillColor(self.secondary)
        self.canvas.drawRightString(x + w - 15 * mm, y + h - 6 * mm, "B" if comparison_points else "")
        self.canvas.setStrokeColor(self.muted)
        self.canvas.line(plot_x, plot_y, plot_x + plot_w, plot_y)
        self.canvas.line(plot_x, plot_y, plot_x, plot_y + plot_h)
        self.canvas.setFillColor(self.muted)
        self.canvas.setFont(self.font, 7)
        self.canvas.drawString(plot_x, y + 3 * mm, "0")
        self.canvas.drawRightString(plot_x + plot_w, y + 3 * mm, f"{max_x:.0f}d")
        self.canvas.drawString(x + 3 * mm, plot_y + plot_h - 1 * mm, f"{max_y:.0f}")

        if project.surgery_plan.enabled:
            self._chart_marker(plot_x, plot_y, plot_w, plot_h, max_x, project.surgery_plan.stop_day, colors.orange, "Stop")
            self._chart_marker(plot_x, plot_y, plot_w, plot_h, max_x, project.surgery_plan.surgery_day, colors.red, "Surgery")
            self._chart_marker(plot_x, plot_y, plot_w, plot_h, max_x, project.surgery_plan.resume_day, colors.green, "Resume")

        self._line_chart(primary_points, plot_x, plot_y, plot_w, plot_h, max_x, max_y, self.primary)
        if comparison_points:
            self._line_chart(comparison_points, plot_x, plot_y, plot_w, plot_h, max_x, max_y, self.secondary)
        self.current_y = y - 5 * mm

    def _chart_marker(self, x: float, y: float, w: float, h: float, max_x: float, value: float | None, color, label: str) -> None:
        if value is None or value < 0 or value > max_x:
            return
        marker_x = x + (value / max(max_x, 1)) * w
        self.canvas.setStrokeColor(color)
        self.canvas.setDash(3, 3)
        self.canvas.line(marker_x, y, marker_x, y + h)
        self.canvas.setDash()
        self.canvas.setFillColor(color)
        self.canvas.setFont(self.font, 6.5)
        self.canvas.drawString(marker_x + 2, y + h - 8, label)

    def _line_chart(self, points: list[tuple[float, float]], x: float, y: float, w: float, h: float, max_x: float, max_y: float, color) -> None:
        if len(points) < 2:
            return
        path = self.canvas.beginPath()
        for index, (day, value) in enumerate(points):
            point_x = x + (day / max(max_x, 1)) * w
            point_y = y + (value / max(max_y, 1)) * h
            if index == 0:
                path.moveTo(point_x, point_y)
            else:
                path.lineTo(point_x, point_y)
        self.canvas.setStrokeColor(color)
        self.canvas.setLineWidth(1.4)
        self.canvas.drawPath(path, stroke=1, fill=0)

    def labs_and_safety(self, project: ProjectPayload, request: ReportPdfRequest) -> None:
        self.section_title("Labs / Safety")
        calibration = ", ".join(f"{key}: {value:.3f}x" for key, value in project.calibration_factors.items()) or "-"
        self.card(
            "Labs and calibration",
            [
                f"Lab rows: {len(project.labs)}",
                f"Calibration: {calibration}",
            ],
        )
        safety = project.safety_checklist
        self.card(
            "Safety checklist",
            [
                f"Smoker: {_yes_no(safety.is_smoker)}",
                f"VTE history: {_yes_no(safety.history_vte)}",
                f"Migraine: {_yes_no(safety.has_migraine)}",
                f"Uterus/ovaries present: {_yes_no(safety.has_uterus_ovaries)}",
                f"Recent bleeding: {_yes_no(safety.recent_bleeding)}",
                f"Interactors: {', '.join(safety.selected_interactors) or '-'}",
            ],
        )
        validation = request.latest_validation
        if validation:
            self.card(
                "Validation",
                [
                    f"Rows: {validation.metrics.n}",
                    f"MAE: {validation.metrics.mae:.2f}",
                    f"RMSE: {validation.metrics.rmse:.2f}",
                    f"Bias: {validation.metrics.bias:.2f}",
                    f"Median absolute error: {validation.metrics.median_absolute_error:.2f}",
                ],
            )

    def surgery(self, project: ProjectPayload) -> None:
        self.section_title("Surgery")
        plan = project.surgery_plan
        self.card(
            "Surgery plan",
            [
                f"Enabled: {_yes_no(plan.enabled)}",
                f"Type: {_safe_text(plan.selected_surgery_type)} / Anesthesia: {_safe_text(plan.anesthesia_type)}",
                f"Stop: {_safe_text(plan.stop_date or plan.stop_day)}",
                f"Surgery: {_safe_text(plan.surgery_date or plan.surgery_day)}",
                f"Resume: {_safe_text(plan.resume_date or plan.resume_day)}",
                f"Safe threshold: {_safe_text(plan.safe_threshold_ng_dl)} ng/dL",
            ],
        )


def create_report_pdf(request: ReportPdfRequest) -> bytes:
    report = ReportPdf()
    report.header(request)
    report.profile(request.project)
    report.regimens(request.project)
    report.simulation_summary(request)
    report.labs_and_safety(request.project, request)
    report.surgery(request.project)
    return report.finish()
