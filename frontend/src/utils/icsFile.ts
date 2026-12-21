import type { ProjectEnvelope } from "../types/api";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function padDate(value: number) {
  return String(value).padStart(2, "0");
}

function toIcsDateTime(date: Date) {
  return [
    date.getFullYear(),
    padDate(date.getMonth() + 1),
    padDate(date.getDate()),
    "T",
    padDate(date.getHours()),
    padDate(date.getMinutes()),
    "00",
  ].join("");
}

function escapeText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function toIcsUntil(date: Date) {
  return `${date.getFullYear()}${padDate(date.getMonth() + 1)}${padDate(date.getDate())}T235959`;
}

function makeEvent(summary: string, description: string, start: Date, uid: string, end?: Date, extraLines: string[] = []) {
  const eventEnd = end ?? new Date(start.getTime() + 30 * 60 * 1000);
  return [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${toIcsDateTime(new Date())}`,
    `DTSTART:${toIcsDateTime(start)}`,
    `DTEND:${toIcsDateTime(eventEnd)}`,
    `SUMMARY:${escapeText(summary)}`,
    `DESCRIPTION:${escapeText(description)}`,
    ...extraLines,
    "END:VEVENT",
  ];
}

function startDateFromProject(project: ProjectEnvelope["project"]) {
  const startBase = project.profile.first_hrt_date ? new Date(`${project.profile.first_hrt_date}T09:00:00`) : new Date();
  const startAtNine = new Date(startBase);
  startAtNine.setHours(9, 0, 0, 0);
  return startAtNine;
}

function dateFromProjectDay(projectStart: Date, day: number | null | undefined) {
  if (day == null || !Number.isFinite(day)) {
    return null;
  }
  return new Date(projectStart.getTime() + day * MS_PER_DAY);
}

function dateFromIsoOrDay(projectStart: Date, dateValue: string | null | undefined, day: number | null | undefined) {
  if (dateValue) {
    const parsed = new Date(`${dateValue}T09:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return dateFromProjectDay(projectStart, day);
}

export function buildIcsContent(project: ProjectEnvelope["project"]) {
  const startAtNine = startDateFromProject(project);
  const durationDays = project.settings.default_simulation_days || 90;
  const language = project.settings.language === "EN" ? "EN" : "KO";

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//AndroFrame//Hormone Schedule//${language}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:AndroFrame HRT Schedule",
  ];

  const allRegimens = [
    ...project.regimens.map((regimen, index) => ({ regimen, label: "A", index })),
    ...((project.compare_mode ? project.comparison_regimens ?? [] : [])).map((regimen, index) => ({
      regimen,
      label: "B",
      index,
    })),
  ];

  allRegimens.forEach(({ regimen, label, index }) => {
    const intervalDays = Math.max(regimen.interval_days, 1 / 24);
    const durationDaysForRegimen = regimen.is_cycling ? Math.max(regimen.duration_days, 1) : 1;
    const until = new Date(startAtNine.getTime() + durationDays * MS_PER_DAY);
    const untilString = toIcsUntil(until);
    const frequency =
      intervalDays < 1
        ? `RRULE:FREQ=HOURLY;INTERVAL=${Math.max(1, Math.round(intervalDays * 24))};UNTIL=${untilString}`
        : `RRULE:FREQ=DAILY;INTERVAL=${Math.max(1, Math.round(intervalDays))};UNTIL=${untilString}`;

    for (let offsetIndex = 0; offsetIndex < durationDaysForRegimen; offsetIndex += 1) {
      const start = new Date(
        startAtNine.getTime() + (regimen.offset_days + offsetIndex) * MS_PER_DAY,
      );
      lines.push(
        ...makeEvent(
          `[${label}] ${regimen.drug_name} (${regimen.dose_mg}mg)`,
          [
            "AndroFrame reminder",
            `Scenario=${label}`,
            `Route=${regimen.route ?? "Unknown"}`,
            `Dose=${regimen.dose_mg}mg`,
            `Interval=${intervalDays} day(s)`,
            `Cycling=${regimen.is_cycling ? "yes" : "no"}`,
          ].join("\n"),
          start,
          `regimen-${label}-${index + 1}-${offsetIndex + 1}@androframe.app`,
          undefined,
          [frequency],
        ),
      );
    }
  });

  if (project.surgery_plan.enabled) {
    const surgeryEvents = [
      {
        label: "HRT Stop",
        date: dateFromIsoOrDay(startAtNine, project.surgery_plan.stop_date, project.surgery_plan.stop_day),
        description: "Planned hormone cessation date",
      },
      {
        label: "Surgery",
        date: dateFromIsoOrDay(startAtNine, project.surgery_plan.surgery_date, project.surgery_plan.surgery_day),
        description: [
          "Planned surgery date",
          project.surgery_plan.selected_surgery_type ? `Type=${project.surgery_plan.selected_surgery_type}` : "",
          project.surgery_plan.anesthesia_type ? `Anesthesia=${project.surgery_plan.anesthesia_type}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      },
      {
        label: "HRT Resume",
        date: dateFromIsoOrDay(startAtNine, project.surgery_plan.resume_date, project.surgery_plan.resume_day),
        description: "Planned hormone resumption date",
      },
    ];

    surgeryEvents.forEach((event, index) => {
      if (!event.date) {
        return;
      }
      lines.push(
        ...makeEvent(event.label, event.description, event.date, `surgery-${index + 1}@androframe.app`),
      );
    });
  }

  lines.push("END:VCALENDAR");
  return lines.join("\n");
}

export function downloadIcsFile(project: ProjectEnvelope["project"]) {
  const blob = new Blob([buildIcsContent(project)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `androframe-schedule-${new Date().toISOString().slice(0, 10)}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}
