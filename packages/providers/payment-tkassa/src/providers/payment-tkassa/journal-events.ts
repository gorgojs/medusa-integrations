import { defineEvents, type EventAttributeDef } from "@gorgo/event-logger"
import en from "./event-log-i18n/en.json"
import ru from "./event-log-i18n/ru.json"

/**
 * Events of the T-Kassa provider in the integration's journal, under the source `integration:tkassa`
 * and the instance of the integration that took the payment.
 *
 * A payment lives for days, from checkout to capture or cancel and maybe a refund weeks later,
 * each step reported by webhook. There is no run around that, so the events of one payment are
 * tied by `vendor_payment_id`, the payment's id at the vendor, a facet: filtering on it shows the
 * whole story of one payment. `payment_id` is not used: in the journal it names Medusa's payment.
 * `payment_session_id` is Medusa's payment session the payment was made for: through it the order
 * page finds these events, the session leads to the order when the journal is read.
 *
 * Request and response bodies stay in stdout at `debug`: they carry the card's mask and the
 * terminal's credentials, which the journal has no reason to keep.
 */

const K = "tkassa.eventLog"
const event = (id: string) => ({ label: `${K}.events.${id}.label`, message: `${K}.events.${id}.message` })
const label = (key: string) => `${K}.attributes.${key}`

const vendorPaymentId = { type: "code", label: label("vendor_payment_id"), facet: true } as const satisfies EventAttributeDef
const paymentSessionId = { type: "code", label: label("payment_session_id"), facet: true } as const satisfies EventAttributeDef
const amount = { type: "number", label: label("amount") } as const satisfies EventAttributeDef
const status = { type: "code", label: label("status"), facet: true } as const satisfies EventAttributeDef

export const tkassaEvents = defineEvents({
  "payment.created": {
    ...event("paymentCreated"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      amount,
      status,
      receipt: { type: "boolean", label: label("receipt") },
    },
  },
  "payment.captured": {
    ...event("paymentCaptured"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, amount, status },
  },
  "payment.canceled": {
    ...event("paymentCanceled"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, status },
  },
  "payment.refunded": {
    ...event("paymentRefunded"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, amount, status },
  },
  "webhook.received": {
    ...event("webhookReceived"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      status,
      action: { type: "code", label: label("action"), facet: true },
    },
  },
  "webhook.rejected": {
    ...event("webhookRejected"),
    level: "warn",
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      reason: {
        type: "code",
        label: label("reason"),
        facet: true,
        values: { incomplete: `${K}.values.reason.incomplete`, bad_token: `${K}.values.reason.bad_token` },
      },
    },
  },
  "request.failed": {
    ...event("requestFailed"),
    level: "error",
    attributes: {
      operation: { type: "code", label: label("operation"), facet: true },
      vendor_payment_id: vendorPaymentId,
      error_code: { type: "code", label: label("error_code"), facet: true },
      error: { type: "text", label: label("error") },
    },
  },
})

export type TkassaEvents = typeof tkassaEvents

/**
 * Texts of the catalog in en and ru. Admin loads them into its i18n; the writer hands them to the
 * journal for readers outside Admin, such as Gorgo's cloud.
 */
export const tkassaTranslations = { en, ru }
