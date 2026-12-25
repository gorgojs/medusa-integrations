import type { CloudPaymentsCulture, CustomerReceipt, WidgetParams } from "../types/cloudpayments"
import { cultureFor } from "./culture"

export type CloudPaymentsRefundRecord = {
  /** CloudPayments' transaction id of the refund. */
  transaction_id: number
  /** Major units. */
  amount: number
  /** Medusa's refund idempotency key, sent as `X-Request-ID`. */
  idempotency_key?: string | null
}

/**
 * What the provider keeps in a Medusa payment session and payment. Medusa merges the data the
 * storefront sent into it (`payment-module.js:169`), so every key the provider owns is written,
 * `null` when unset: a key left out would keep whatever the storefront put there.
 */
export type CloudPaymentsSessionData = {
  session_id: string | null
  /** The integration instance whose keys run this payment. */
  instance_id: string | null
  cart_id: string | null
  /** The Medusa customer the widget passes as `accountId`; Check compares `AccountId` with it. */
  account_id: string | null
  /** Major units, as the widget got it. */
  amount: number | null
  currency_code: string | null
  capture: boolean | null
  culture: CloudPaymentsCulture | null
  /** The parameters of `widget.start`. */
  widget: WidgetParams | null
  /** The receipt of the payment, when receipts are on. */
  receipt: CustomerReceipt | null
  transaction_id: number | null
  /** The last CloudPayments status the provider saw. */
  status: string | null
  refunds: CloudPaymentsRefundRecord[]
}

/** The keys a storefront may put in the session data. Everything else is dropped. */
export const SESSION_INPUT_KEYS = new Set(["session_id", "culture"])

export type SessionInput = {
  sessionId?: string
  culture?: CloudPaymentsCulture
  /** Keys the storefront sent that this package does not take. */
  dropped: string[]
}

/** Reads what the storefront sent with the session, keeping only the keys this package takes. */
export function readSessionInput(data: Record<string, unknown> | undefined | null): SessionInput {
  const input = data ?? {}
  return {
    sessionId: typeof input.session_id === "string" && input.session_id ? input.session_id : undefined,
    culture: cultureFor(input.culture),
    dropped: Object.keys(input).filter((key) => !SESSION_INPUT_KEYS.has(key)),
  }
}

/** The provider's data with every key set, `null` when unknown. */
export function toPaymentData(values: Partial<CloudPaymentsSessionData>): CloudPaymentsSessionData {
  return {
    session_id: values.session_id ?? null,
    instance_id: values.instance_id ?? null,
    cart_id: values.cart_id ?? null,
    account_id: values.account_id ?? null,
    amount: values.amount ?? null,
    currency_code: values.currency_code ?? null,
    capture: values.capture ?? null,
    culture: values.culture ?? null,
    widget: values.widget ?? null,
    receipt: values.receipt ?? null,
    transaction_id: values.transaction_id ?? null,
    status: values.status ?? null,
    refunds: values.refunds ?? [],
  }
}

/** CloudPayments' transaction id kept in the data, if it is one. */
export function readTransactionId(data: Record<string, unknown> | undefined | null): number | undefined {
  const value = data?.transaction_id
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value
  }
  if (typeof value === "string" && /^\d{1,15}$/.test(value)) {
    return Number(value)
  }
  return undefined
}

/** The refunds already recorded in the data. */
export function readRefunds(data: Record<string, unknown> | undefined | null): CloudPaymentsRefundRecord[] {
  const refunds = data?.refunds
  return Array.isArray(refunds) ? (refunds as CloudPaymentsRefundRecord[]) : []
}

/** The receipt kept in the data, if there is one. */
export function readReceipt(data: Record<string, unknown> | undefined | null): CustomerReceipt | undefined {
  const receipt = data?.receipt as CustomerReceipt | undefined
  return receipt && Array.isArray(receipt.items) && receipt.items.length ? receipt : undefined
}
