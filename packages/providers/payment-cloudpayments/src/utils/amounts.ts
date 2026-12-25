import { BigNumberInput } from "@medusajs/framework/types"
import { MathBN, MedusaError } from "@medusajs/framework/utils"

/** bignumber.js ROUND_HALF_UP. */
const ROUND_HALF_UP = 4

/**
 * A Medusa amount, in major units, as CloudPayments takes it: a dot and two digits after it (D,
 * "Подтверждение оплаты", "Возврат денег"). Rounds half up; never multiplies, both keep major units.
 */
export function toAmountString(amount: BigNumberInput): string {
  const value = MathBN.convert(amount)
  if (!value.isFinite() || value.isNegative()) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid CloudPayments amount: ${String(amount)}`)
  }
  return value.decimalPlaces(2, ROUND_HALF_UP).toFixed(2)
}

/** The same amount as the JSON number CloudPayments reads. */
export function toAmountNumber(amount: BigNumberInput): number {
  return Number(toAmountString(amount))
}

/**
 * Whether an amount CloudPayments reported equals the expected one once both have two decimals.
 * Anything unreadable is not equal.
 */
export function sameAmount(notified: unknown, expected: BigNumberInput | null | undefined): boolean {
  if (expected === null || expected === undefined) {
    return false
  }
  if (typeof notified !== "string" && typeof notified !== "number") {
    return false
  }
  if (typeof notified === "string" && !/^\d+(\.\d+)?$/.test(notified.trim())) {
    return false
  }
  try {
    return toAmountString(typeof notified === "string" ? notified.trim() : notified) === toAmountString(expected)
  } catch {
    return false
  }
}

/** An amount in kopecks, the unit the receipt arithmetic runs in. */
export function toKopecks(amount: BigNumberInput): number {
  return Number(MathBN.convert(toAmountString(amount)).multipliedBy(100).toFixed(0))
}

/** Kopecks back to major units with two decimals. */
export function fromKopecks(kopecks: number): number {
  return Number((kopecks / 100).toFixed(2))
}
