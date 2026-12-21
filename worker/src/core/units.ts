/**
 * Testosterone unit conversion.
 *
 * Base unit is ng/dL. The alternate clinical unit is nmol/L.
 * Conversion factor: 1 ng/dL = 0.0347 nmol/L (MW 288.42 g/mol).
 */

export const NMOL_PER_NG_DL = 0.0347;

export type UnitType = "ng/dL" | "nmol/L";

export function convertNgDlToNmol(value: number): number {
  return value * NMOL_PER_NG_DL;
}

export function convertNmolToNgDl(value: number): number {
  return value / NMOL_PER_NG_DL;
}

export function convertSeriesNgDlToNmol(values: ArrayLike<number>): number[] {
  return Array.from(values, (value) => convertNgDlToNmol(value));
}
