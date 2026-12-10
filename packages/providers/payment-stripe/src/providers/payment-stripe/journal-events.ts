import { defineEvents, type EventAttributeDef } from "@gorgo/event-logger"
import en from "./event-log-i18n/en.json"
import ru from "./event-log-i18n/ru.json"

/**
 * Events of the Stripe provider in the integration's journal, under the source `integration:stripe`
 * and the instance of the integration that took the payment.
 *
 * A payment lives for days, from checkout to capture and maybe a refund weeks later, partly reported
 * by webhook. There is no run around that, so the events of one payment are tied by
 * `vendor_payment_id`, the PaymentIntent's id, a facet: filtering on it shows the whole story of one
 * payment. `payment_session_id` is Medusa's payment session the PaymentIntent was made for: through
 * it the order page finds these events.
 *
 * No request or response body goes here, and no key, client secret, signature or card detail: the
 * bodies stay in stdout at `debug`, and only ids, amounts and statuses reach the journal.
 */

const K = "stripe.eventLog"
const event = (id: string) => ({ label: `${K}.events.${id}.label`, message: `${K}.events.${id}.message` })
const label = (key: string) => `${K}.attributes.${key}`

const vendorPaymentId = { type: "code", label: label("vendor_payment_id"), facet: true } as const satisfies EventAttributeDef
const paymentSessionId = { type: "code", label: label("payment_session_id"), facet: true } as const satisfies EventAttributeDef
const amount = { type: "number", label: label("amount") } as const satisfies EventAttributeDef
const currency = { type: "code", label: label("currency") } as const satisfies EventAttributeDef
const status = { type: "code", label: label("status"), facet: true } as const satisfies EventAttributeDef
const medusaStatus = { type: "code", label: label("medusa_status"), facet: true } as const satisfies EventAttributeDef
const operation = { type: "code", label: label("operation"), facet: true } as const satisfies EventAttributeDef
const eventId = { type: "code", label: label("event_id") } as const satisfies EventAttributeDef
const eventType = { type: "code", label: label("event_type"), facet: true } as const satisfies EventAttributeDef
const refundId = { type: "code", label: label("refund_id") } as const satisfies EventAttributeDef
const reasonValues = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, `${K}.values.reason.${id}`]))

export const stripeEvents = defineEvents({
  "payment.created": {
    ...event("paymentCreated"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      amount,
      currency,
      status,
      capture_method: { type: "code", label: label("capture_method"), facet: true },
    },
  },
  "payment.authorized": {
    ...event("paymentAuthorized"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, amount, currency, status },
  },
  "payment.not_authorized": {
    ...event("paymentNotAuthorized"),
    level: "warn",
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, status, medusa_status: medusaStatus },
  },
  "payment.captured": {
    ...event("paymentCaptured"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, amount, currency, status },
  },
  "payment.canceled": {
    ...event("paymentCanceled"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, status, operation },
  },
  "payment.refunded": {
    ...event("paymentRefunded"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, refund_id: refundId, amount, currency, status },
  },
  "payment.status_checked": {
    ...event("paymentStatusChecked"),
    level: "debug",
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, status, medusa_status: medusaStatus },
  },
  "payment.status_unexpected": {
    ...event("paymentStatusUnexpected"),
    level: "warn",
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, status, operation },
  },
  "webhook.received": {
    ...event("webhookReceived"),
    attributes: {
      event_id: eventId,
      event_type: eventType,
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      amount,
      currency,
      action: { type: "code", label: label("action"), facet: true },
    },
  },
  "webhook.rejected": {
    ...event("webhookRejected"),
    level: "warn",
    attributes: {
      reason: {
        type: "code",
        label: label("reason"),
        facet: true,
        values: reasonValues("no_secret", "no_signature", "no_body", "bad_signature"),
      },
      error: { type: "text", label: label("error") },
    },
  },
  "webhook.ignored": {
    ...event("webhookIgnored"),
    attributes: {
      event_id: eventId,
      event_type: eventType,
      vendor_payment_id: vendorPaymentId,
      reason: {
        type: "code",
        label: label("reason"),
        facet: true,
        values: reasonValues("unhandled_type", "no_session", "medusa_refund"),
      },
    },
  },
  "webhook.unrecorded": {
    ...event("webhookUnrecorded"),
    attributes: { event_id: eventId, event_type: eventType, object_id: { type: "code", label: label("object_id") }, vendor_payment_id: vendorPaymentId },
  },
  "refund.failed": {
    ...event("refundFailed"),
    level: "error",
    attributes: {
      event_id: eventId,
      refund_id: refundId,
      vendor_payment_id: vendorPaymentId,
      medusa_refund_id: { type: "code", label: label("medusa_refund_id") },
    },
  },
  "request.failed": {
    ...event("requestFailed"),
    level: "error",
    attributes: {
      operation,
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      error_type: { type: "code", label: label("error_type"), facet: true },
      error_code: { type: "code", label: label("error_code"), facet: true },
      decline_code: { type: "code", label: label("decline_code"), facet: true },
      request_id: { type: "code", label: label("request_id") },
      error: { type: "text", label: label("error") },
    },
  },
})

export type StripeEvents = typeof stripeEvents

/**
 * Texts of the catalog in en and ru. Admin loads them into its i18n; the writer hands them to the
 * journal for readers outside Admin, such as Gorgo's cloud.
 */
export const stripeTranslations = { en, ru }
