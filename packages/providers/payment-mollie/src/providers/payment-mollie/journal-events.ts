import { defineEvents, type EventAttributeDef } from "@gorgo/medusa-integration"
import en from "./event-log-i18n/en.json"
import ru from "./event-log-i18n/ru.json"

/**
 * Events of the Mollie provider in the integration's journal, under the source `integration:mollie`
 * and the instance of the integration that took the payment.
 *
 * A payment lives for days: it is created at checkout, paid on Mollie's page, captured, refunded
 * maybe weeks later, and Mollie reports each change by webhook. There is no run around that, so the
 * events of one payment are tied by `vendor_payment_id`, the payment's `tr_…` id at Mollie, a facet:
 * filtering on it shows the whole story of one payment. `payment_id` is not used: in the journal it
 * names Medusa's payment. `payment_session_id` is Medusa's payment session the payment was made for.
 *
 * Request and response bodies stay in stdout at `debug`: they carry the buyer's addresses and email,
 * which the journal has no reason to keep. The API key is never written anywhere.
 */

const K = "mollie.eventLog"
const event = (id: string) => ({ label: `${K}.events.${id}.label`, message: `${K}.events.${id}.message` })
const label = (key: string) => `${K}.attributes.${key}`

const vendorPaymentId = { type: "code", label: label("vendor_payment_id"), facet: true } as const satisfies EventAttributeDef
const paymentSessionId = { type: "code", label: label("payment_session_id"), facet: true } as const satisfies EventAttributeDef
const amount = { type: "number", label: label("amount") } as const satisfies EventAttributeDef
const currency = { type: "code", label: label("currency") } as const satisfies EventAttributeDef
const status = { type: "code", label: label("status"), facet: true } as const satisfies EventAttributeDef
const refundId = { type: "code", label: label("refund_id") } as const satisfies EventAttributeDef
const error = { type: "text", label: label("error") } as const satisfies EventAttributeDef

export const mollieEvents = defineEvents({
  "payment.created": {
    ...event("paymentCreated"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      cart_id: { type: "code", label: label("cart_id") },
      amount,
      currency,
      status,
      mode: { type: "code", label: label("mode"), facet: true },
    },
  },
  "payment.replaced": {
    ...event("paymentReplaced"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      previous_payment_id: { type: "code", label: label("previous_payment_id") },
      payment_session_id: paymentSessionId,
      amount,
      currency,
    },
  },
  "payment.authorized": {
    ...event("paymentAuthorized"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      status,
      method: { type: "code", label: label("method"), facet: true },
    },
  },
  "payment.failed": {
    ...event("paymentFailed"),
    level: "warn",
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, reason: { type: "text", label: label("reason") } },
  },
  "payment.status_retrieved": {
    ...event("paymentStatusRetrieved"),
    level: "debug",
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      status,
      session_status: { type: "code", label: label("session_status") },
    },
  },
  "payment.status_unknown": {
    ...event("paymentStatusUnknown"),
    level: "warn",
    attributes: { vendor_payment_id: vendorPaymentId, status },
  },
  "payment.captured": {
    ...event("paymentCaptured"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      capture_id: { type: "code", label: label("capture_id") },
      status,
    },
  },
  "payment.refunded": {
    ...event("paymentRefunded"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, refund_id: refundId, amount, currency, status },
  },
  "refund.failed": {
    ...event("refundFailed"),
    level: "warn",
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, refund_id: refundId, amount, currency, status },
  },
  "payment.canceled": {
    ...event("paymentCanceled"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId },
  },
  "authorization.released": {
    ...event("authorizationReleased"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId },
  },
  "payment.cancel_deferred": {
    ...event("paymentCancelDeferred"),
    level: "warn",
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, error },
  },
  "payment.cancel_failed": {
    ...event("paymentCancelFailed"),
    level: "warn",
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, error },
  },
  "payment.orphan_settled": {
    ...event("paymentOrphanSettled"),
    level: "warn",
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      settlement: {
        type: "code",
        label: label("settlement"),
        facet: true,
        values: { refunded: `${K}.values.settlement.refunded`, released: `${K}.values.settlement.released` },
      },
      refund_id: refundId,
      amount,
      currency,
    },
  },
  "cart.unreadable": {
    ...event("cartUnreadable"),
    level: "warn",
    attributes: { payment_session_id: paymentSessionId, error },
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
      reason: {
        type: "code",
        label: label("reason"),
        facet: true,
        values: {
          no_payment_id: `${K}.values.reason.no_payment_id`,
          unknown_payment: `${K}.values.reason.unknown_payment`,
        },
      },
    },
  },
  "webhook.ignored": {
    ...event("webhookIgnored"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      status,
      reason: {
        type: "code",
        label: label("reason"),
        facet: true,
        values: {
          no_session: `${K}.values.reason.no_session`,
          unsupported_status: `${K}.values.reason.unsupported_status`,
        },
      },
    },
  },
  "request.failed": {
    ...event("requestFailed"),
    level: "error",
    attributes: {
      operation: { type: "code", label: label("operation"), facet: true },
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      http_status: { type: "code", label: label("http_status"), facet: true },
      error_code: { type: "code", label: label("error_code"), facet: true },
      field: { type: "code", label: label("field") },
      error,
    },
  },
})

export type MollieEvents = typeof mollieEvents

/**
 * Texts of the catalog in en and ru. Admin loads them into its i18n; the writer hands them to the
 * journal for readers outside Admin, such as Gorgo's cloud.
 */
export const mollieTranslations = { en, ru }
