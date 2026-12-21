/**
 * Calibration factors from measured labs.
 *
 * Ported from `backend/app/core/calibration.py`. A factor scales one route's
 * simulated contribution so the curve matches an observed lab value.
 */

import { DRUG_DB } from "./drugDb";
import { HormoneAnalyzer, type ScheduleItem } from "./pk";

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

export function calculateCalibrationFactor(
  analyzer: HormoneAnalyzer,
  scheduleList: ScheduleItem[],
  labDay: number,
  labValue: number,
  targetRoute = "Injection",
  currentFactors: Record<string, number> = {},
): number {
  if (labValue <= 0) {
    return 1.0;
  }

  const calcFactors = { ...currentFactors, [targetRoute]: 1.0 };
  const otherSchedule = scheduleList.filter(
    (item) => DRUG_DB[item.name] && DRUG_DB[item.name].type !== targetRoute,
  );
  const targetSchedule = scheduleList.filter(
    (item) => DRUG_DB[item.name] && DRUG_DB[item.name].type === targetRoute,
  );

  const days = Math.trunc(labDay) + 1;
  const other = analyzer.simulateSchedule(otherSchedule, {
    days,
    resolution: 24,
    calibrationFactors: calcFactors,
  });
  const target = analyzer.simulateSchedule(targetSchedule, {
    days,
    resolution: 24,
    calibrationFactors: { [targetRoute]: 1.0 },
  });

  const tSim = other.tDays;
  const lowerBound = Math.max(0, labDay - 0.5);
  const upperBound = labDay + 0.1;

  // Prefer the trough inside the sampling window, matching how a pre-dose draw
  // is taken; fall back to the nearest sample when the window is empty.
  let actualIdx = -1;
  let bestTotal = Infinity;
  for (let i = 0; i < tSim.length; i += 1) {
    if (tSim[i] >= lowerBound && tSim[i] <= upperBound) {
      const total = other.concentration[i] + target.concentration[i];
      if (total < bestTotal) {
        bestTotal = total;
        actualIdx = i;
      }
    }
  }

  if (actualIdx === -1) {
    let bestDistance = Infinity;
    for (let i = 0; i < tSim.length; i += 1) {
      const distance = Math.abs(tSim[i] - labDay);
      if (distance < bestDistance) {
        bestDistance = distance;
        actualIdx = i;
      }
    }
  }

  const concOther = other.concentration[actualIdx];
  const concTarget = target.concentration[actualIdx];

  if (concTarget < 0.1) {
    return 1.0;
  }

  return clamp((labValue - concOther) / concTarget, 0.1, 5.0);
}

export type LabHistoryRecord = { day: number; value: number };

/** Recent labs count for more, weighted by exp(day / 14). */
export function calculateWeightedCalibrationFactor(
  analyzer: HormoneAnalyzer,
  scheduleList: ScheduleItem[],
  labHistory: LabHistoryRecord[],
  targetRoute = "Injection",
  currentFactors: Record<string, number> = {},
): number {
  if (!labHistory.length) {
    return 1.0;
  }

  let weightedSum = 0;
  let weightTotal = 0;
  for (const record of labHistory) {
    const factor = calculateCalibrationFactor(
      analyzer,
      scheduleList,
      Number(record.day),
      Number(record.value),
      targetRoute,
      currentFactors,
    );
    const weight = Math.exp(Number(record.day) / 14.0);
    weightedSum += factor * weight;
    weightTotal += weight;
  }

  return weightTotal > 0 ? weightedSum / weightTotal : 1.0;
}
