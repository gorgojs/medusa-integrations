import { defineEvents, type EventAttributeDef } from "@gorgo/medusa-integration"
import en from "./event-log-i18n/en.json"
import ru from "./event-log-i18n/ru.json"

/**
 * Events of the Authorize.net provider in the integration's journal, under the source
 * `integration:authorizenet` and the instance of the integration that took the payment.
 *
 * A payment lives for days: it is authorized at checkout, maybe held for review, captured, settled
 * once a day and refunded maybe weeks later. There is no run around that, so the events of one
 * payment are tied by `vendor_payment_id`, the payment's `transId` at Authorize.net, a facet:
 * filtering on it shows the whole story of one payment. `payment_id` is not used: in the journal it
 * names Medusa's payment. `payment_session_id` is Medusa's payment session the payment was made for.
 *
 * Request and response bodies stay in stdout at `debug`: they carry the buyer's addresses and email.
 * The card token, the transaction key and the signature key are never written anywhere.
 */

const K = "authorizenet.eventLog"
const event = (id: string) => ({ label: `${K}.events.${id}.label`, message: `${K}.events.${id}.message` })
const label = (key: string) => `${K}.attributes.${key}`

const vendorPaymentId = { type: "code", label: label("vendor_payment_id"), facet: true } as const satisfies EventAttributeDef
const paymentSessionId = { type: "code", label: label("payment_session_id"), facet: true } as const satisfies EventAttributeDef
const amount = { type: "number", label: label("amount") } as const satisfies EventAttributeDef
const currency = { type: "code", label: label("currency") } as const satisfies EventAttributeDef
const status = { type: "code", label: label("status"), facet: true } as const satisfies EventAttributeDef
const eventType = { type: "code", label: label("event_type"), facet: true } as const satisfies EventAttributeDef
const notificationId = { type: "code", label: label("notification_id") } as const satisfies EventAttributeDef
const error = { type: "text", label: label("error") } as const satisfies EventAttributeDef

export const authorizenetEvents = defineEvents({
  "payment.initiated": {
    ...event("paymentInitiated"),
    attributes: {
      payment_session_id: paymentSessionId,
      amount,
      currency,
      express: { type: "boolean", label: label("express") },
    },
  },
  "payment.authorized": {
    ...event("paymentAuthorized"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      amount,
      currency,
      status,
      transaction_type: { type: "code", label: label("transaction_type"), facet: true },
    },
  },
  "payment.held": {
    ...event("paymentHeld"),
    level: "warn",
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, amount, currency },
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
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, amount, currency },
  },
  "payment.refunded": {
    ...event("paymentRefunded"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      refund_transaction_id: { type: "code", label: label("refund_transaction_id") },
      amount,
      currency,
      voided: { type: "boolean", label: label("voided") },
    },
  },
  "payment.canceled": {
    ...event("paymentCanceled"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, status },
  },
  "payment.cancel_failed": {
    ...event("paymentCancelFailed"),
    level: "warn",
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, error },
  },
  "payment.review_declined": {
    ...event("paymentReviewDeclined"),
    level: "warn",
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, notification_id: notificationId },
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
      event_type: eventType,
      notification_id: notificationId,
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
        values: {
          no_signature_key: `${K}.values.reason.no_signature_key`,
          no_signature: `${K}.values.reason.no_signature`,
          no_raw_body: `${K}.values.reason.no_raw_body`,
          bad_signature: `${K}.values.reason.bad_signature`,
          no_event: `${K}.values.reason.no_event`,
        },
      },
    },
  },
  "webhook.ignored": {
    ...event("webhookIgnored"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      event_type: eventType,
      notification_id: notificationId,
      reason: {
        type: "code",
        label: label("reason"),
        facet: true,
        values: {
          not_recorded: `${K}.values.reason.not_recorded`,
          own_transaction: `${K}.values.reason.own_transaction`,
          not_handled: `${K}.values.reason.not_handled`,
          no_session: `${K}.values.reason.no_session`,
          lookup_failed: `${K}.values.reason.lookup_failed`,
        },
      },
      error,
    },
  },
  "request.failed": {
    ...event("requestFailed"),
    level: "error",
    attributes: {
      operation: { type: "code", label: label("operation"), facet: true },
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      error_code: { type: "code", label: label("error_code"), facet: true },
      response_code: { type: "code", label: label("response_code"), facet: true },
      http_status: { type: "code", label: label("http_status") },
      error,
    },
  },
})

export type AuthorizenetEvents = typeof authorizenetEvents

/**
 * Texts of the catalog in en and ru. Admin loads them into its i18n; the writer hands them to the
 * journal for readers outside Admin, such as Gorgo's cloud.
 */
export const authorizenetTranslations = { en, ru }
