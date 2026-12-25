import { BigNumberInput, Logger } from "@medusajs/framework/types"
import { MathBN, MedusaError } from "@medusajs/framework/utils"
import {
  CloudPaymentsJsonData,
  CustomerReceipt,
  RECEIPT_LABEL_MAX,
  RECEIPT_METHOD_FULL_PAYMENT,
  RECEIPT_METHOD_PREPAYMENT,
  RECEIPT_OBJECT_SERVICE,
  ReceiptItem,
  ReceiptVat,
  TAXATION_SYSTEMS,
  TaxationKey,
} from "../types/cloudpayments"
import { fromKopecks, toKopecks } from "./amounts"

/** The VAT values a setting takes: `none` is "no VAT", the rest are CloudKassir codes (K, "Vat"). */
export const VAT_SETTINGS = ["none", "0", "5", "7", "10", "22", "105", "107", "110", "122"] as const

export type VatSetting = (typeof VAT_SETTINGS)[number]

/** Rates a Medusa tax line may carry that have a CloudKassir code of the same number. */
const DIRECT_RATES = new Set([0, 5, 7, 10, 22])

/** Ordinary rate → the calculated rate a prepayment receipt takes (Tax Code art. 164 p. 4). */
const CALCULATED_VAT: Record<number, number> = { 5: 105, 7: 107, 10: 110, 22: 122 }

/** Calculated rate → the ordinary rate of the settlement receipt. */
const ORDINARY_VAT: Record<number, number> = { 105: 5, 107: 7, 110: 10, 122: 22 }

export type ReceiptMode = "single" | "prepayment"

export type ReceiptOptions = {
  taxation?: TaxationKey | null
  taxItemDefault?: VatSetting | null
  taxShippingDefault?: VatSetting | null
  /** Tag 1214 for `single` mode, 1–7. A prepayment receipt always takes 1. */
  itemMethod?: number | null
  /** Tag 1212 of goods lines. */
  itemObject?: number | null
  receiptMode?: ReceiptMode | null
}

/** One line of what is being paid for, normalized from a cart or an order. */
export type ReceiptSourceLine = {
  title: string
  quantity: number
  /** The line's total after discounts, tax included, in major units. */
  total: BigNumberInput
  /** The sum of the line's tax rates in percent; `null` when it has no tax lines. */
  taxRate?: number | null
}

export type ReceiptSource = {
  items: ReceiptSourceLine[]
  shipping: ReceiptSourceLine[]
  email?: string | null
  phone?: string | null
}

/** A setting value as a receipt VAT code. */
export function vatFromSetting(setting: VatSetting | null | undefined): ReceiptVat {
  if (!setting || setting === "none") {
    return null
  }
  return Number(setting) as ReceiptVat
}

/**
 * The VAT code for a Medusa tax rate. 0, 5, 7, 10 and 22 give the same code; no rate gives the
 * setting; any other rate (20 expired on 2025-12-31) gives the setting and a `warn`.
 */
export function vatForRate(
  rate: number | null | undefined,
  fallback: VatSetting | null | undefined,
  logger?: Logger
): ReceiptVat {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) {
    return vatFromSetting(fallback)
  }
  const rounded = Math.round(rate * 100) / 100
  if (DIRECT_RATES.has(rounded)) {
    return rounded as ReceiptVat
  }
  logger?.warn(
    `CloudPayments receipt: tax rate ${rounded}% has no CloudKassir VAT code, using the default ${fallback ?? "none"}`
  )
  return vatFromSetting(fallback)
}

/** The calculated rate of a prepayment receipt; 0, "no VAT" and calculated codes stay. */
export function toCalculatedVat(vat: ReceiptVat): ReceiptVat {
  return vat !== null && CALCULATED_VAT[vat] ? (CALCULATED_VAT[vat] as ReceiptVat) : vat
}

/** The ordinary rate of a settlement receipt; any other code stays. */
export function toOrdinaryVat(vat: ReceiptVat): ReceiptVat {
  return vat !== null && ORDINARY_VAT[vat] ? (ORDINARY_VAT[vat] as ReceiptVat) : vat
}

/** A phone as CloudKassir takes it: digits with a leading `+`, or nothing. */
export function normalizePhone(phone: string | null | undefined): string | undefined {
  const digits = phone?.replace(/\D/g, "") ?? ""
  return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : undefined
}

function label(title: string): string {
  const clean = (title || "").replace(/\s+/g, " ").trim() || "—"
  return clean.length > RECEIPT_LABEL_MAX ? `${clean.slice(0, RECEIPT_LABEL_MAX - 1)}…` : clean
}

type DraftLine = {
  title: string
  quantity: number
  kopecks: number
  vat: ReceiptVat
  object: number
  goods: boolean
}

/**
 * Spreads `diff` kopecks over the goods lines in proportion to their amounts, the remainder on the
 * last one, so the receipt sums to the payment exactly.
 */
function spread(lines: DraftLine[], diff: number) {
  if (diff === 0) {
    return
  }
  const goods = lines.filter((line) => line.goods)
  const targets = goods.length ? goods : lines
  const base = targets.reduce((sum, line) => sum + line.kopecks, 0)
  let given = 0
  targets.forEach((line, index) => {
    const share =
      index === targets.length - 1
        ? diff - given
        : base > 0
          ? Math.trunc((diff * line.kopecks) / base)
          : 0
    line.kopecks += share
    given += share
  })
}

/** One line, or two when its amount does not divide by its quantity: one unit carries the rest. */
function toItems(line: DraftLine, method: number): ReceiptItem[] {
  const base = {
    label: label(line.title),
    vat: line.vat,
    method,
    object: line.object,
    unitCode: 0,
  }
  const quantity = Math.max(1, Math.round(line.quantity))
  if (line.kopecks % quantity === 0) {
    const price = fromKopecks(line.kopecks / quantity)
    return [{ ...base, price, quantity, amount: fromKopecks(line.kopecks) }]
  }
  const unit = Math.floor(line.kopecks / quantity)
  const rest = line.kopecks - unit * (quantity - 1)
  return [
    { ...base, price: fromKopecks(unit), quantity: quantity - 1, amount: fromKopecks(unit * (quantity - 1)) },
    { ...base, price: fromKopecks(rest), quantity: 1, amount: fromKopecks(rest) },
  ]
}

/**
 * The `CustomerReceipt` of a payment (K). One line per cart item with its total after discounts,
 * the delivery as a service line, the difference to the payment amount spread over the goods.
 * In `prepayment` mode every line is a full prepayment (method 1) at the calculated rate.
 */
export function buildReceipt(
  source: ReceiptSource,
  options: ReceiptOptions,
  context: { amount: BigNumberInput; logger?: Logger }
): CustomerReceipt {
  const prepayment = options.receiptMode === "prepayment"
  const method = prepayment ? RECEIPT_METHOD_PREPAYMENT : (options.itemMethod ?? RECEIPT_METHOD_FULL_PAYMENT)
  const itemObject = options.itemObject ?? 1
  const asVat = (vat: ReceiptVat) => (prepayment ? toCalculatedVat(vat) : vat)

  const lines: DraftLine[] = [
    ...source.items.map((item) => ({
      title: item.title,
      quantity: item.quantity,
      kopecks: toKopecks(item.total),
      vat: asVat(vatForRate(item.taxRate, options.taxItemDefault, context.logger)),
      object: itemObject,
      goods: true,
    })),
    ...source.shipping
      .map((shipping) => ({
        title: shipping.title,
        quantity: 1,
        kopecks: toKopecks(shipping.total),
        vat: asVat(vatForRate(shipping.taxRate, options.taxShippingDefault, context.logger)),
        object: RECEIPT_OBJECT_SERVICE,
        goods: false,
      }))
      .filter((line) => line.kopecks > 0),
  ]

  if (!lines.length) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "CloudPayments receipt: the cart has no lines")
  }

  const amount = toKopecks(context.amount)
  spread(lines, amount - lines.reduce((sum, line) => sum + line.kopecks, 0))

  const empty = lines.find((line) => line.kopecks <= 0)
  if (empty) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `CloudPayments receipt: the line "${label(empty.title)}" comes to zero, CloudKassir takes no such line`
    )
  }

  const receipt: CustomerReceipt = {
    items: lines.flatMap((line) => toItems(line, method)),
    amounts: { electronic: fromKopecks(amount) },
  }
  if (options.taxation && TAXATION_SYSTEMS[options.taxation] !== undefined) {
    receipt.taxationSystem = TAXATION_SYSTEMS[options.taxation]
  }
  if (source.email) {
    receipt.email = source.email
  }
  const phone = normalizePhone(source.phone)
  if (phone) {
    receipt.phone = phone
  }
  return receipt
}

/** The sum of a receipt's lines in kopecks. */
export function receiptItemsTotal(receipt: CustomerReceipt): number {
  return receipt.items.reduce((sum, item) => sum + toKopecks(item.amount), 0)
}

/** The sum of a receipt's `amounts` in kopecks. */
export function receiptAmountsTotal(receipt: CustomerReceipt): number {
  const amounts = receipt.amounts ?? ({} as CustomerReceipt["amounts"])
  return [amounts.electronic, amounts.advancePayment, amounts.credit, amounts.provision]
    .filter((value): value is number => typeof value === "number")
    .reduce((sum, value) => sum + toKopecks(value), 0)
}

/**
 * Whether a receipt adds up: its lines, its `amounts` and the operation amount are equal to the
 * kopeck (K: "сумма которых равна сумме позиций").
 */
export function receiptMatches(receipt: CustomerReceipt, amount: BigNumberInput): boolean {
  if (!receipt || !Array.isArray(receipt.items) || !receipt.items.length) {
    return false
  }
  try {
    const expected = toKopecks(amount)
    return receiptItemsTotal(receipt) === expected && receiptAmountsTotal(receipt) === expected
  } catch {
    return false
  }
}

/**
 * The receipt of a refund. A full refund repeats the payment's receipt; a partial one is one line
 * for the amount refunded, at the default item rate, as T-Kassa does: a refund is not tied to cart
 * lines in Medusa (К1).
 */
export function buildRefundReceipt(
  payment: CustomerReceipt,
  amount: BigNumberInput,
  cartId: string,
  options: ReceiptOptions
): CustomerReceipt {
  const kopecks = toKopecks(amount)
  if (kopecks === receiptItemsTotal(payment)) {
    return { ...payment, items: payment.items.map((item) => ({ ...item })), amounts: { electronic: fromKopecks(kopecks) } }
  }
  const method = payment.items[0]?.method ?? RECEIPT_METHOD_FULL_PAYMENT
  const vat = vatFromSetting(options.taxItemDefault)
  const value = fromKopecks(kopecks)
  return {
    ...payment,
    items: [
      {
        label: label(`Возврат по корзине ${cartId}`),
        price: value,
        quantity: 1,
        amount: value,
        vat: method === RECEIPT_METHOD_PREPAYMENT ? toCalculatedVat(vat) : vat,
        method,
        object: payment.items[0]?.object ?? 1,
        unitCode: 0,
      },
    ],
    amounts: { electronic: value },
  }
}

/**
 * The settlement receipt sent after shipping in `prepayment` mode: the payment's lines as a full
 * settlement (method 4) at ordinary rates, paid by the advance.
 */
export function buildPostSaleReceipt(payment: CustomerReceipt): CustomerReceipt {
  const items = payment.items.map((item) => ({
    ...item,
    method: RECEIPT_METHOD_FULL_PAYMENT,
    vat: toOrdinaryVat(item.vat),
  }))
  const total = items.reduce((sum, item) => sum + toKopecks(item.amount), 0)
  return {
    ...payment,
    items,
    amounts: { electronic: 0, advancePayment: fromKopecks(total) },
  }
}

/** Where `confirm`, `refund` and token payments take a receipt. */
export function toJsonData(receipt: CustomerReceipt): CloudPaymentsJsonData {
  return { cloudPayments: { customerReceipt: receipt } }
}

/** The sum of a line's tax rates, or `null` when it has none. */
export function sumTaxRates(taxLines: Array<{ rate?: BigNumberInput | null }> | null | undefined): number | null {
  if (!taxLines?.length) {
    return null
  }
  return taxLines.reduce((sum, line) => sum + (line.rate === null || line.rate === undefined ? 0 : MathBN.convert(line.rate).toNumber()), 0)
}
