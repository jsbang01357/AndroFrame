/**
 * Testosterone pharmacokinetics.
 *
 * Ported from `backend/app/core/pk.py`. Two models are used:
 *
 * - `batemanFunction`: one-compartment with first-order absorption, applied by
 *   superposition for most formulations.
 * - `nebidoTwoCompartment`: depot -> central -> peripheral ODE model, used for
 *   testosterone undecanoate (long-acting IM), whose release kinetics are not
 *   well described by superposed Bateman curves.
 *
 * Internal mass balance is computed in ng/L and converted to the analyte base
 * unit (ng/dL, factor 0.1) before being returned.
 */

import {
  ANALYTE_PROFILE,
  DRUG_DB,
  ROUTE_CONSTANTS,
  getNebido2cParams,
  isDepotUndecanoate,
  type DrugInfo,
} from "./drugDb";

/** ng/L -> ng/dL */
export const NG_PER_L_TO_BASE_UNIT = ANALYTE_PROFILE.base_unit === "ng/dL" ? 0.1 : 1.0;

export type ScheduleItem = {
  name: string;
  type?: string | null;
  dose: number;
  interval: number;
  offset?: number;
  duration?: number;
  is_cycling?: boolean;
  nebido_2c_params?: Record<string, number> | null;
};

export type ProfileInput = {
  user_weight?: number;
  user_age?: number;
  ast?: number;
  alt?: number;
  body_fat?: number;
  user_height?: number;
};

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

/** numpy.linspace(0, stop, num) with the endpoint included. */
function linspace(stop: number, num: number): Float64Array {
  const out = new Float64Array(num);
  if (num === 1) {
    out[0] = 0;
    return out;
  }
  const step = stop / (num - 1);
  for (let i = 0; i < num; i += 1) {
    out[i] = i * step;
  }
  // Match numpy, which sets the final sample to `stop` exactly.
  out[num - 1] = stop;
  return out;
}

/** numpy.arange(0, stop, step). */
function arange(stop: number, step: number): number[] {
  const out: number[] = [];
  if (step <= 0) {
    return out;
  }
  const count = Math.max(0, Math.ceil(stop / step));
  for (let i = 0; i < count; i += 1) {
    const value = i * step;
    if (value >= stop) {
      break;
    }
    out.push(value);
  }
  return out;
}

/** numpy.searchsorted(sorted, value) with side="left". */
function searchSorted(sorted: Float64Array, value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (sorted[mid] < value) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return low;
}

export class HormoneAnalyzer {
  readonly weight: number;
  readonly height: number;
  readonly age: number;
  readonly ast: number;
  readonly alt: number;
  readonly bodyFat: number;
  readonly bmi: number;

  constructor({
    user_weight = 70.0,
    user_age = 25,
    ast = 20.0,
    alt = 20.0,
    body_fat = 22.0,
    user_height = 170.0,
  }: ProfileInput = {}) {
    this.weight = Math.max(Number(user_weight), 30.0);
    this.height = Math.max(Number(user_height), 100.0);
    this.age = Math.trunc(Number(user_age));
    this.ast = Number(ast);
    this.alt = Number(alt);
    this.bodyFat = Number(body_fat);
    this.bmi = this.weight / (this.height / 100) ** 2;
  }

  /** Solve the Bateman peak-time relation for ka by Newton's method. */
  private solveKaNewton(tPeak: number, ke: number): number {
    if (tPeak <= 0) {
      return 100.0;
    }

    let ka = 1.0 / (tPeak / 2.5);
    if (ka <= ke) {
      ka = ke * 2.0;
    }

    for (let i = 0; i < 15; i += 1) {
      if (ka <= 1e-5) {
        ka = 1e-5;
      }
      const fVal = tPeak * (ka - ke) - (Math.log(ka) - Math.log(ke));
      const fPrime = tPeak - 1.0 / ka;
      if (Math.abs(fPrime) < 1e-7) {
        break;
      }
      const delta = fVal / fPrime;
      ka -= delta;
      if (Math.abs(delta) < 1e-5) {
        break;
      }
    }

    if (ka <= ke) {
      ka = ke + 0.01;
    }
    return ka;
  }

  getKaKe(drug: DrugInfo): { ka: number; ke: number } {
    const ke = Math.LN2 / drug.half_life;
    return { ka: this.solveKaNewton(drug.t_peak, ke), ke };
  }

  private liverMetabolismFactor(): number {
    const limit = 40.0;
    if (this.ast > limit || this.alt > limit) {
      const excess = Math.max(this.ast, this.alt) - limit;
      return Math.min(1.0 + (excess / 10.0) * 0.02, 1.2);
    }
    return 1.0;
  }

  private bodyFatAdjustment(): number {
    return clamp(1.0 + (this.bodyFat - 22.0) * 0.008, 0.8, 1.5);
  }

  private bmiAdjustment(): number {
    return clamp(1.0 + (this.bmi - 22.0) * 0.01, 0.9, 1.3);
  }

  private firstPassAdjustment(routeType: string): number {
    if (routeType === "Oral" || routeType === "Anti-Androgen") {
      return clamp(1.0 + (this.age - 25) * 0.002, 0.85, 1.15);
    }
    return 1.0;
  }

  /** One-compartment model with first-order absorption, in the analyte base unit. */
  batemanAt(
    t: number,
    dose: number,
    ka: number,
    ke: number,
    f: number,
    esterFactor: number,
    routeType: string,
  ): number {
    const vdConst = ROUTE_CONSTANTS[routeType] ?? 4.0;
    const totalVolume = this.weight * vdConst * this.bodyFatAdjustment() * this.bmiAdjustment();
    const adjustedF = f * this.firstPassAdjustment(routeType) * this.liverMetabolismFactor();
    const effectiveDoseNg = dose * adjustedF * esterFactor * 1_000_000;

    const kaSafe = ka === ke ? ke + 1e-5 : ka;
    const coefficient = (effectiveDoseNg * kaSafe) / (totalVolume * (kaSafe - ke));
    const conc = coefficient * (Math.exp(-ke * t) - Math.exp(-kaSafe * t)) * NG_PER_L_TO_BASE_UNIT;
    return Math.max(conc, 0);
  }

  /**
   * Depot two-compartment model solved with explicit Euler steps.
   *
   * State variables carry ng of drug:
   *   dA0/dt = -ka*A0
   *   dA1/dt =  ka*A0 - (k10+k12)*A1 + k21*A2
   *   dA2/dt =  k12*A1 - k21*A2
   */
  nebidoTwoCompartment(
    tHours: Float64Array,
    doseTimesHours: number[],
    doseMg: number,
    f: number,
    esterFactor: number,
    routeType: string,
    drugName?: string | null,
    params?: Record<string, number> | null,
  ): Float64Array {
    const conc = new Float64Array(tHours.length);
    if (tHours.length === 0) {
      return conc;
    }

    const p = getNebido2cParams(
      drugName,
      { weight: this.weight, age: this.age, body_fat: this.bodyFat },
      params,
    );
    const ka = Math.max(p.ka, 1e-6);
    const k10 = Math.max(p.k10, 1e-8);
    const k12 = Math.max(p.k12, 1e-8);
    const k21 = Math.max(p.k21, 1e-8);
    const doseScale = Math.max(p.dose_scale ?? 1.0, 1e-6);
    const vcScale = Math.max(p.vc_scale ?? 1.0, 1e-6);

    let dt = tHours.length > 1 ? tHours[1] - tHours[0] : 1.0;
    if (dt <= 0) {
      dt = 1.0;
    }

    const vdConst = ROUTE_CONSTANTS[routeType] ?? 4.0;
    const vcLitres = Math.max(
      this.weight * vdConst * this.bodyFatAdjustment() * this.bmiAdjustment() * vcScale,
      1e-6,
    );

    const effectiveF = f * this.liverMetabolismFactor();
    const doseNg = doseMg * effectiveF * esterFactor * 1_000_000.0 * doseScale;
    if (doseNg <= 0) {
      return conc;
    }

    const addAt = new Float64Array(tHours.length);
    for (const doseTime of doseTimesHours) {
      if (doseTime < 0) {
        continue;
      }
      let idx = clamp(searchSorted(tHours, doseTime), 0, tHours.length - 1);
      if (idx > 0 && Math.abs(tHours[idx] - doseTime) > Math.abs(tHours[idx - 1] - doseTime)) {
        idx -= 1;
      }
      addAt[idx] += doseNg;
    }

    let depot = 0.0;
    let central = 0.0;
    let peripheral = 0.0;

    for (let i = 0; i < tHours.length; i += 1) {
      if (addAt[i] !== 0) {
        depot += addAt[i];
      }

      conc[i] = Math.max((central / vcLitres) * NG_PER_L_TO_BASE_UNIT, 0.0);

      if (i === tHours.length - 1) {
        break;
      }

      const dDepot = -ka * depot;
      const dCentral = ka * depot - (k10 + k12) * central + k21 * peripheral;
      const dPeripheral = k12 * central - k21 * peripheral;

      depot = Math.max(depot + dDepot * dt, 0.0);
      central = Math.max(central + dCentral * dt, 0.0);
      peripheral = Math.max(peripheral + dPeripheral * dt, 0.0);
    }

    return conc;
  }

  /** Simulate a full schedule; returns time in days and concentration in ng/dL. */
  simulateSchedule(
    scheduleList: ScheduleItem[],
    {
      days = 30,
      resolution = 24,
      calibrationFactors = {},
      stopDay = null,
      resumeDay = null,
    }: {
      days?: number;
      resolution?: number;
      calibrationFactors?: Record<string, number>;
      stopDay?: number | null;
      resumeDay?: number | null;
    } = {},
  ): { tDays: Float64Array; concentration: Float64Array } {
    const totalHours = days * 24.0;
    const numPoints = Math.max(2, Math.trunc(days * resolution));
    const tHours = linspace(totalHours, numPoints);
    const totalConc = new Float64Array(numPoints);

    const tDays = new Float64Array(numPoints);
    for (let i = 0; i < numPoints; i += 1) {
      tDays[i] = tHours[i] / 24.0;
    }

    if (!scheduleList.length) {
      return { tDays, concentration: totalConc };
    }

    for (const item of scheduleList) {
      const drug = DRUG_DB[item.name];
      if (!drug) {
        continue;
      }

      const dose = Number(item.dose);
      const intervalDays = Number(item.interval);
      if (intervalDays < 0.01) {
        continue;
      }

      const isCycling = Boolean(item.is_cycling);
      const offsetDays = Number(item.offset ?? 0.0);
      const durationDays = Number(item.duration ?? 1.0);
      const routeType = drug.type;
      const cf = Number(calibrationFactors[routeType] ?? 1.0);
      const isDepot = isDepotUndecanoate(item.name, routeType);

      let allDoseTimes: number[] = [];
      for (const startTime of arange(totalHours, intervalDays * 24.0)) {
        if (isCycling) {
          for (let doseDay = 0; doseDay < Math.trunc(durationDays); doseDay += 1) {
            const doseTime = startTime + offsetDays * 24.0 + doseDay * 24.0;
            if (doseTime < totalHours) {
              allDoseTimes.push(doseTime);
            }
          }
        } else {
          allDoseTimes.push(startTime);
        }
      }

      if (stopDay !== null && stopDay !== undefined) {
        const stopHour = stopDay * 24.0;
        if (resumeDay !== null && resumeDay !== undefined) {
          const resumeHour = resumeDay * 24.0;
          allDoseTimes = allDoseTimes.filter((dt) => dt <= stopHour || dt >= resumeHour);
        } else {
          allDoseTimes = allDoseTimes.filter((dt) => dt <= stopHour);
        }
      }

      if (isDepot) {
        if (!allDoseTimes.length) {
          continue;
        }
        const depotConc = this.nebidoTwoCompartment(
          tHours,
          allDoseTimes,
          dose,
          drug.bioavailability,
          drug.ester_factor,
          routeType,
          item.name,
          item.nebido_2c_params ?? null,
        );
        for (let i = 0; i < numPoints; i += 1) {
          totalConc[i] += depotConc[i] * cf;
        }
        continue;
      }

      const { ka, ke } = this.getKaKe(drug);
      for (const doseT of allDoseTimes) {
        for (let i = 0; i < numPoints; i += 1) {
          const shifted = tHours[i] - doseT;
          if (shifted < 0) {
            continue;
          }
          totalConc[i] +=
            this.batemanAt(shifted, dose, ka, ke, drug.bioavailability, drug.ester_factor, routeType) * cf;
        }
      }
    }

    return { tDays, concentration: totalConc };
  }
}

export type Regimen = {
  id?: string | null;
  drug_name: string;
  route?: string | null;
  dose_mg: number;
  interval_days: number;
  offset_days?: number;
  duration_days?: number;
  is_cycling?: boolean;
  nebido_2c_params?: Record<string, number> | null;
};

export function regimenToScheduleItem(regimen: Regimen): ScheduleItem {
  return {
    name: regimen.drug_name,
    type: regimen.route ?? null,
    dose: Number(regimen.dose_mg ?? 0),
    interval: Number(regimen.interval_days ?? 1),
    offset: Number(regimen.offset_days ?? 0),
    duration: Number(regimen.duration_days ?? 1),
    is_cycling: Boolean(regimen.is_cycling),
    nebido_2c_params: regimen.nebido_2c_params ?? null,
  };
}
