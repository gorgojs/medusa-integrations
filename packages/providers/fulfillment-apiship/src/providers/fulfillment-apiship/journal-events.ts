import { defineEvents, type EventAttributeDef } from "@gorgo/medusa-integration"
import en from "./event-log-i18n/en.json"
import ru from "./event-log-i18n/ru.json"

/**
 * Events of the ApiShip provider in the integration's journal, under the source `integration:apiship`
 * and the instance of the integration that shipped the order.
 *
 * A shipment lives for days, from the order created in ApiShip to its label and maybe a cancel.
 * There is no run around that, so its events are tied by `vendor_order_id`, the order's id in
 * ApiShip, a facet: filtering on it shows the whole story of one shipment. `order_id` is Medusa's
 * order, through which the order page finds them.
 *
 * Request and response bodies stay in stdout at `debug`: they carry the buyer's address and phone,
 * which the journal has no reason to keep. The token never leaves the client.
 */

const K = "apiship.eventLog"
const event = (id: string) => ({ label: `${K}.events.${id}.label`, message: `${K}.events.${id}.message` })
const label = (key: string) => `${K}.attributes.${key}`

const vendorOrderId = { type: "code", label: label("vendor_order_id"), facet: true } as const satisfies EventAttributeDef
const orderId = { type: "entity", entity: "order", label: label("order_id"), facet: true } as const satisfies EventAttributeDef
const fulfillmentId = { type: "code", label: label("fulfillment_id") } as const satisfies EventAttributeDef
const providerKey = { type: "code", label: label("provider_key"), facet: true } as const satisfies EventAttributeDef
const deliveryType = {
  type: "code",
  label: label("delivery_type"),
  facet: true,
  values: { "1": `${K}.values.delivery_type.door`, "2": `${K}.values.delivery_type.point` },
} as const satisfies EventAttributeDef
const shippingOptionId = { type: "code", label: label("shipping_option_id") } as const satisfies EventAttributeDef
const cartId = { type: "code", label: label("cart_id") } as const satisfies EventAttributeDef
const trackingNumber = { type: "code", label: label("tracking_number") } as const satisfies EventAttributeDef
const count = (key: string) => ({ type: "count" as const, label: label(key) })
const error = { type: "text", label: label("error") } as const satisfies EventAttributeDef

export const apishipEvents = defineEvents({
  "rates.calculated": {
    ...event("ratesCalculated"),
    level: "debug",
    attributes: {
      shipping_option_id: shippingOptionId,
      cart_id: cartId,
      delivery_type: deliveryType,
      tariffs: count("tariffs"),
      allowed: count("allowed"),
      cached: { type: "boolean", label: label("cached") },
    },
  },
  "rates.unavailable": {
    ...event("ratesUnavailable"),
    level: "warn",
    attributes: {
      shipping_option_id: shippingOptionId,
      cart_id: cartId,
      delivery_type: deliveryType,
      tariffs: count("tariffs"),
    },
  },
  "shipment.created": {
    ...event("shipmentCreated"),
    attributes: {
      vendor_order_id: vendorOrderId,
      order_id: orderId,
      fulfillment_id: fulfillmentId,
      provider_key: providerKey,
      tariff_id: { type: "code", label: label("tariff_id") },
      delivery_type: deliveryType,
      point_id: { type: "code", label: label("point_id") },
      tracking_number: trackingNumber,
      reused: { type: "boolean", label: label("reused") },
    },
  },
  "shipment.documents_pending": {
    ...event("documentsPending"),
    level: "warn",
    attributes: { vendor_order_id: vendorOrderId, order_id: orderId, error },
  },
  "shipment.canceled": {
    ...event("shipmentCanceled"),
    attributes: { vendor_order_id: vendorOrderId, order_id: orderId },
  },
  "documents.retrieved": {
    ...event("documentsRetrieved"),
    attributes: {
      vendor_order_id: vendorOrderId,
      kind: {
        type: "code",
        label: label("kind"),
        facet: true,
        values: { label: `${K}.values.kind.label`, waybill: `${K}.values.kind.waybill` },
      },
      tracking_number: trackingNumber,
      has_label: { type: "boolean", label: label("has_label") },
    },
  },
  "documents.synced": {
    ...event("documentsSynced"),
    attributes: { checked: count("checked"), updated: count("updated"), failed: count("failed") },
  },
  "request.failed": {
    ...event("requestFailed"),
    level: "error",
    attributes: {
      operation: { type: "code", label: label("operation"), facet: true },
      vendor_order_id: vendorOrderId,
      order_id: orderId,
      http_status: { type: "code", label: label("http_status"), facet: true },
      error_code: { type: "code", label: label("error_code"), facet: true },
      error,
    },
  },
})

export type ApishipEvents = typeof apishipEvents

/**
 * Texts of the catalog in en and ru. Admin loads them into its i18n; the writer hands them to the
 * journal for readers outside Admin, such as Gorgo's cloud.
 */
export const apishipTranslations = { en, ru }
