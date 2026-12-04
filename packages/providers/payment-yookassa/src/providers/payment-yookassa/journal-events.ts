import { defineEvents, type EventAttributeDef } from "@gorgo/medusa-integration"
import en from "./event-log-i18n/en.json"
import ru from "./event-log-i18n/ru.json"

/**
 * Events of the YooKassa provider in the integration's journal.
 *
 * A payment lives for days: it is created at checkout, captured or canceled later, refunded maybe
 * weeks after, and YooKassa reports each step by webhook. There is no run around that, so the
 * events of one payment are tied by `vendor_payment_id`, the payment's id at YooKassa, a facet:
 * filtering on it shows the whole story of one payment. `payment_id` is not used: in the journal it
 * names Medusa's payment. `payment_session_id` is Medusa's payment session the payment was made for:
 * through it the order page finds these events, the session leads to the order when the journal is read.
 *
 * Request and response bodies stay in stdout at `debug`: they carry the buyer's contacts and the
 * card's mask, which the journal has no reason to keep.
 */

const K = "yookassa.eventLog"
const event = (id: string) => ({ label: `${K}.events.${id}.label`, message: `${K}.events.${id}.message` })
const label = (key: string) => `${K}.attributes.${key}`

const vendorPaymentId = { type: "code", label: label("vendor_payment_id"), facet: true } as const satisfies EventAttributeDef
const paymentSessionId = { type: "code", label: label("payment_session_id"), facet: true } as const satisfies EventAttributeDef
const amount = { type: "number", label: label("amount") } as const satisfies EventAttributeDef
const currency = { type: "code", label: label("currency") } as const satisfies EventAttributeDef
const error = { type: "text", label: label("error") } as const satisfies EventAttributeDef

export const yookassaEvents = defineEvents({
  "payment.created": {
    ...event("paymentCreated"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      amount,
      currency,
      status: { type: "code", label: label("status"), facet: true },
      receipt: { type: "boolean", label: label("receipt") },
    },
  },
  "payment.captured": {
    ...event("paymentCaptured"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, amount, currency },
  },
  "payment.canceled": {
    ...event("paymentCanceled"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId },
  },
  "payment.refunded": {
    ...event("paymentRefunded"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, amount, currency },
  },
  "webhook.received": {
    ...event("webhookReceived"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      notification: { type: "code", label: label("notification"), facet: true },
      action: { type: "code", label: label("action"), facet: true },
    },
  },
  "webhook.rejected": {
    ...event("webhookRejected"),
    level: "warn",
    attributes: {
      vendor_payment_id: vendorPaymentId,
      notification: { type: "code", label: label("notification"), facet: true },
    },
  },
  "receipt.skipped": {
    ...event("receiptSkipped"),
    level: "warn",
    attributes: { payment_session_id: paymentSessionId, cart_id: { type: "code", label: label("cart_id") }, error },
  },
  "request.failed": {
    ...event("requestFailed"),
    level: "error",
    attributes: {
      operation: { type: "code", label: label("operation"), facet: true },
      vendor_payment_id: vendorPaymentId,
      http_status: { type: "code", label: label("http_status") },
      error,
    },
  },
})

export type YookassaEvents = typeof yookassaEvents

/**
 * Texts of the catalog in en and ru. Admin loads them into its i18n; the writer hands them to the
 * journal for readers outside Admin, such as Gorgo's cloud.
 */
export const yookassaTranslations = { en, ru }
