/**
 * Concentration metrics.
 *
 * Ported from `backend/app/core/metrics.py`. `summary` reproduces the legacy
 * `calculate_stats` behaviour: trough and average are taken over the
 * maintenance (steady-state) span only, so the initial rise from zero — and any
 * post-cessation decay — does not drag the trough to 0.
 */

export const STEADY_STATE_PEAK_RATIO = 0.99;

export type Summary = {
  peak: number;
  trough: number;
  average: number;
  fluctuation: number;
  max_slope: number;
};

type Series = ArrayLike<number>;

export function peak(values: Series): number {
  if (!values.length) {
    return 0.0;
  }
  let out = -Infinity;
  for (let i = 0; i < values.length; i += 1) {
    if (values[i] > out) {
      out = values[i];
    }
  }
  return out;
}

export function trough(values: Series): number {
  if (!values.length) {
    return 0.0;
  }
  let out = Infinity;
  for (let i = 0; i < values.length; i += 1) {
    if (values[i] < out) {
      out = values[i];
    }
  }
  return out;
}

export function average(values: Series): number {
  if (!values.length) {
    return 0.0;
  }
  let total = 0;
  for (let i = 0; i < values.length; i += 1) {
    total += values[i];
  }
  return total / values.length;
}

export function maxSlope(values: Series, tDays: Series): number {
  if (values.length <= 1 || tDays.length <= 1) {
    return 0.0;
  }
  let out = Number.NaN;
  for (let i = 1; i < values.length; i += 1) {
    const dt = tDays[i] - tDays[i - 1];
    if (dt === 0) {
      continue;
    }
    const slope = Math.abs((values[i] - values[i - 1]) / dt);
    if (Number.isNaN(out) || slope > out) {
      out = slope;
    }
  }
  return Number.isNaN(out) ? 0.0 : out;
}

/**
 * Values between the first and last near-peak sample.
 *
 * With a single peak, everything after it counts, so a decaying tail is kept
 * but the initial ramp is not.
 */
export function steadyStateSlice(values: Series): number[] {
  const array = Array.from(values);
  if (!array.length) {
    return array;
  }

  const peakValue = peak(array);
  if (peakValue <= 0) {
    return array;
  }

  const threshold = peakValue * STEADY_STATE_PEAK_RATIO;
  let firstIdx = -1;
  let lastIdx = -1;
  for (let i = 0; i < array.length; i += 1) {
    if (array[i] >= threshold) {
      if (firstIdx === -1) {
        firstIdx = i;
      }
      lastIdx = i;
    }
  }

  if (firstIdx === -1) {
    return array;
  }
  if (firstIdx === lastIdx) {
    return array.slice(firstIdx);
  }
  return array.slice(firstIdx, lastIdx + 1);
}

/** Peak-to-trough swing as a percentage of the maintenance average. */
export function fluctuation(values: Series): number {
  const maintenance = steadyStateSlice(values);
  const avg = average(maintenance);
  if (avg <= 0) {
    return 0.0;
  }
  return ((peak(values) - trough(maintenance)) / avg) * 100.0;
}

export function summary(values: Series, tDays: Series): Summary {
  if (!values.length || peak(values) <= 0) {
    return { peak: 0.0, trough: 0.0, average: 0.0, fluctuation: 0.0, max_slope: 0.0 };
  }

  const maintenance = steadyStateSlice(values);
  const peakValue = peak(values);
  const troughValue = trough(maintenance);
  const avgValue = average(maintenance);

  return {
    peak: peakValue,
    trough: troughValue,
    average: avgValue,
    fluctuation: avgValue > 0 ? ((peakValue - troughValue) / avgValue) * 100.0 : 0.0,
    max_slope: maxSlope(values, tDays),
  };
}

export function rmse(observed: number[], predicted: number[]): number {
  if (!observed.length) {
    return 0.0;
  }
  let total = 0;
  for (let i = 0; i < observed.length; i += 1) {
    total += (predicted[i] - observed[i]) ** 2;
  }
  return Math.sqrt(total / observed.length);
}

export function mae(observed: number[], predicted: number[]): number {
  if (!observed.length) {
    return 0.0;
  }
  let total = 0;
  for (let i = 0; i < observed.length; i += 1) {
    total += Math.abs(predicted[i] - observed[i]);
  }
  return total / observed.length;
}

export function bias(observed: number[], predicted: number[]): number {
  if (!observed.length) {
    return 0.0;
  }
  let total = 0;
  for (let i = 0; i < observed.length; i += 1) {
    total += predicted[i] - observed[i];
  }
  return total / observed.length;
}

export function medianAbsoluteError(observed: number[], predicted: number[]): number {
  if (!observed.length) {
    return 0.0;
  }
  const errors = observed.map((value, index) => Math.abs(predicted[index] - value)).sort((a, b) => a - b);
  const mid = Math.floor(errors.length / 2);
  return errors.length % 2 === 0 ? (errors[mid - 1] + errors[mid]) / 2 : errors[mid];
}
