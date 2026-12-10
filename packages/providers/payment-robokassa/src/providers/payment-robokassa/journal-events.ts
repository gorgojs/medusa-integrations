import { defineEvents, type EventAttributeDef } from "@gorgo/medusa-integration"
import en from "./event-log-i18n/en.json"
import ru from "./event-log-i18n/ru.json"

/**
 * Events of the Robokassa provider in the integration's journal, under the source
 * `integration:robokassa` and the instance of the integration that took the payment.
 *
 * A payment lives from checkout to the ResultURL notification and a capture maybe days later. There
 * is no run around that, so the events of one payment are tied by `vendor_payment_id`, the
 * payment's InvoiceID at Robokassa, a facet: filtering on it shows the whole story of one payment.
 * `payment_session_id` is Medusa's payment session the payment was made for: through it the order
 * page finds these events.
 *
 * Request URLs and response bodies stay in stdout at `debug`: they carry the signature, the receipt
 * and the buyer's email, which the journal has no reason to keep.
 */

const K = "robokassa.eventLog"
const event = (id: string) => ({ label: `${K}.events.${id}.label`, message: `${K}.events.${id}.message` })
const label = (key: string) => `${K}.attributes.${key}`

const vendorPaymentId = { type: "code", label: label("vendor_payment_id"), facet: true } as const satisfies EventAttributeDef
const paymentSessionId = { type: "code", label: label("payment_session_id"), facet: true } as const satisfies EventAttributeDef
const amount = { type: "number", label: label("amount") } as const satisfies EventAttributeDef
const currency = { type: "code", label: label("currency") } as const satisfies EventAttributeDef
const state = { type: "code", label: label("state"), facet: true } as const satisfies EventAttributeDef
const status = { type: "code", label: label("status"), facet: true } as const satisfies EventAttributeDef
const operation = { type: "code", label: label("operation"), facet: true } as const satisfies EventAttributeDef

export const robokassaEvents = defineEvents({
  "payment.created": {
    ...event("paymentCreated"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      amount,
      currency,
      receipt: { type: "boolean", label: label("receipt") },
      two_step: { type: "boolean", label: label("two_step") },
      test_mode: { type: "boolean", label: label("test_mode") },
    },
  },
  "payment.status_checked": {
    ...event("paymentStatusChecked"),
    level: "debug",
    attributes: { vendor_payment_id: vendorPaymentId, operation, state, status },
  },
  "payment.status_unexpected": {
    ...event("paymentStatusUnexpected"),
    level: "warn",
    attributes: { vendor_payment_id: vendorPaymentId, operation, state },
  },
  "payment.authorized": {
    ...event("paymentAuthorized"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      state,
      status,
      test_mode: { type: "boolean", label: label("test_mode") },
    },
  },
  "payment.captured": {
    ...event("paymentCaptured"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, amount },
  },
  "payment.refund_requested": {
    ...event("paymentRefundRequested"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      amount,
      refund_request_id: { type: "code", label: label("refund_request_id"), facet: true },
      partial: { type: "boolean", label: label("partial") },
      receipt: { type: "boolean", label: label("receipt") },
    },
  },
  "payment.refund_without_receipt": {
    ...event("paymentRefundWithoutReceipt"),
    level: "warn",
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      amount,
      refund_request_id: { type: "code", label: label("refund_request_id"), facet: true },
    },
  },
  "payment.canceled": {
    ...event("paymentCanceled"),
    attributes: { vendor_payment_id: vendorPaymentId, payment_session_id: paymentSessionId, amount },
  },
  "operation.not_supported": {
    ...event("operationNotSupported"),
    level: "warn",
    attributes: {
      operation: {
        ...operation,
        values: { refundPayment: `${K}.values.operation.refundPayment`, cancelPayment: `${K}.values.operation.cancelPayment` },
      },
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      amount,
      reason: {
        type: "code",
        label: label("reason"),
        facet: true,
        values: {
          no_password3: `${K}.values.reason.no_password3`,
          test_mode: `${K}.values.reason.test_mode`,
          paid_without_hold: `${K}.values.reason.paid_without_hold`,
        },
      },
    },
  },
  "webhook.received": {
    ...event("webhookReceived"),
    attributes: {
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      amount,
      payment_method: { type: "code", label: label("payment_method"), facet: true },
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
        values: { incomplete: `${K}.values.reason.incomplete`, bad_signature: `${K}.values.reason.bad_signature` },
      },
    },
  },
  "request.failed": {
    ...event("requestFailed"),
    level: "error",
    attributes: {
      operation,
      vendor_payment_id: vendorPaymentId,
      payment_session_id: paymentSessionId,
      http_status: { type: "code", label: label("http_status") },
      error_code: { type: "code", label: label("error_code"), facet: true },
      error: { type: "text", label: label("error") },
    },
  },
})

export type RobokassaEvents = typeof robokassaEvents

/**
 * Texts of the catalog in en and ru. Admin loads them into its i18n; the writer hands them to the
 * journal for readers outside Admin, such as Gorgo's cloud.
 */
export const robokassaTranslations = { en, ru }
