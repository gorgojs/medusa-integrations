import { defineEvents, type EventAttributeDef } from "@gorgo/event-logger"
import en from "./event-log-i18n/en.json"
import ru from "./event-log-i18n/ru.json"

/**
 * Events of the PayPal provider in the integration's journal, under the source `integration:paypal`
 * and the instance of the integration that took the payment.
 *
 * A payment lives for days, from checkout to capture and maybe a refund weeks later, partly reported
 * by webhook. There is no run around that, so the events of one payment are tied by
 * `vendor_payment_id`, the PayPal order's id, a facet: filtering on it shows the whole story of one
 * payment. The authorization, capture and refund ids PayPal hangs off the order are attributes of
 * their own. `payment_session_id` is Medusa's payment session the order was made for: through it the
 * order page finds these events.
 *
 * No request or response body goes here, and no client id, client secret, access token or the
 * buyer's details: the bodies stay in stdout at `debug`, and only ids, amounts and statuses reach
 * the journal.
 */

const K = "paypal.eventLog"
const event = (id: string) => ({ label: `${K}.events.${id}.label`, message: `${K}.events.${id}.message` })
const label = (key: string) => `${K}.attributes.${key}`

const vendorPaymentId = { type: "code", label: label("vendor_payment_id"), facet: true } as const satisfies EventAttributeDef
const paymentSessionId = { type: "code", label: label("payment_session_id"), facet: true } as const satisfies EventAttributeDef
const authorizationId = { type: "code", label: label("authorization_id") } as const satisfies EventAttributeDef
const captureId = { type: "code", label: label("capture_id") } as const satisfies EventAttributeDef
const amount = { type: "number", label: label("amount") } as const satisfies EventAttributeDef
const currency = { type: "code", label: label("currency") } as const satisfies EventAttributeDef
const status = { type: "code", label: label("status"), facet: true } as const satisfies EventAttributeDef
const medusaStatus = { type: "code", label: label("medusa_status"), facet: true } as const satisfies EventAttributeDef
const operation = { type: "code", label: label("operation"), facet: true } as const satisfies EventAttributeDef
const eventId = { type: "code", label: label("event_id") } as const satisfies EventAttributeDef
const eventType = { type: "code", label: label("event_type"), facet: true } as const satisfies EventAttributeDef
const resourceId = { type: "code", label: label("resource_id") } as const satisfies EventAttributeDef
const reasonValues = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, `${K}.values.reason.${id}`]))

export const paypalEvents = defineEvents({
  "payment.created": {
    ...event("paymentCreated"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      amount,
      currency,
      status,
      intent: { type: "code", label: label("intent"), facet: true },
      reused: { type: "boolean", label: label("reused") },
    },
  },
  "payment.authorized": {
    ...event("paymentAuthorized"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, authorization_id: authorizationId, amount, currency, status },
  },
  "payment.not_authorized": {
    ...event("paymentNotAuthorized"),
    level: "warn",
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, status, medusa_status: medusaStatus },
  },
  "payment.declined": {
    ...event("paymentDeclined"),
    level: "warn",
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      capture_id: captureId,
      status,
      decline_code: { type: "code", label: label("decline_code"), facet: true },
    },
  },
  "payment.captured": {
    ...event("paymentCaptured"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, capture_id: captureId, amount, currency, status },
  },
  "payment.canceled": {
    ...event("paymentCanceled"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, authorization_id: authorizationId, status },
  },
  "payment.refunded": {
    ...event("paymentRefunded"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      capture_id: captureId,
      refund_id: { type: "code", label: label("refund_id") },
      amount,
      currency,
      status,
    },
  },
  "payment.status_checked": {
    ...event("paymentStatusChecked"),
    level: "debug",
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, status, medusa_status: medusaStatus },
  },
  "payment.status_unexpected": {
    ...event("paymentStatusUnexpected"),
    level: "warn",
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      status,
      operation,
      object: { type: "code", label: label("object"), facet: true },
    },
  },
  "webhook.received": {
    ...event("webhookReceived"),
    attributes: {
      event_id: eventId,
      event_type: eventType,
      resource_id: resourceId,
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
      event_id: eventId,
      reason: {
        type: "code",
        label: label("reason"),
        facet: true,
        values: reasonValues("no_webhook_id", "no_signature", "foreign_cert", "bad_body", "bad_signature"),
      },
      verification_status: { type: "code", label: label("verification_status") },
    },
  },
  "webhook.ignored": {
    ...event("webhookIgnored"),
    attributes: {
      event_id: eventId,
      event_type: eventType,
      resource_id: resourceId,
      reason: { type: "code", label: label("reason"), facet: true, values: reasonValues("unhandled_type", "no_session") },
    },
  },
  "webhook.unrecorded": {
    ...event("webhookUnrecorded"),
    attributes: { event_id: eventId, event_type: eventType, resource_id: resourceId, payment_session_id: paymentSessionId },
  },
  "request.failed": {
    ...event("requestFailed"),
    level: "error",
    attributes: {
      operation,
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      error_code: { type: "code", label: label("error_code"), facet: true },
      http_status: { type: "number", label: label("http_status") },
      debug_id: { type: "code", label: label("debug_id") },
      error: { type: "text", label: label("error") },
    },
  },
})

export type PayPalEvents = typeof paypalEvents

/**
 * Texts of the catalog in en and ru. Admin loads them into its i18n; the writer hands them to the
 * journal for readers outside Admin, such as Gorgo's cloud.
 */
export const paypalTranslations = { en, ru }
