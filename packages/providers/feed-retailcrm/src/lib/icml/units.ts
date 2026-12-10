import type { DimensionUnit, WeightUnit } from "./types"

const round = (value: number, digits: number): number => {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

const toNumber = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === "") {
    return undefined
  }
  const number = typeof value === "number" ? value : Number(value)
  return Number.isFinite(number) ? number : undefined
}

/**
 * Converts a Medusa weight to kilograms with three decimals, the precision
 * ICML keeps. Returns `undefined` for a missing, non-numeric or non-positive
 * value, and for one that rounds to zero.
 */
export const toKg = (value: unknown, unit: WeightUnit): number | undefined => {
  const number = toNumber(value)
  if (number === undefined || number <= 0) {
    return undefined
  }
  const kg = round(unit === "g" ? number / 1000 : number, 3)
  return kg > 0 ? kg : undefined
}

/**
 * Converts a Medusa length to centimeters with three decimals.
 */
export const toCm = (
  value: unknown,
  unit: DimensionUnit
): number | undefined => {
  const number = toNumber(value)
  if (number === undefined || number <= 0) {
    return undefined
  }
  const factor = unit === "mm" ? 0.1 : unit === "m" ? 100 : 1
  const cm = round(number * factor, 3)
  return cm > 0 ? cm : undefined
}

/**
 * A price as ICML writes it: two decimals and a dot.
 */
export const formatPrice = (value: number): string => value.toFixed(2)

/**
 * A weight or a dimension: up to three decimals, no trailing zeros.
 */
export const formatDecimal = (value: number): string =>
  String(round(value, 3))

export { round, toNumber }
