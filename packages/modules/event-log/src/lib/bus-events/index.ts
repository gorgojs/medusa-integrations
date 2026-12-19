import type { EventAttributeDef, EventCatalog, EventTranslations } from "@gorgo/event-logger"
import { BUS_EVENTS_TEXTS } from "./i18n"

/**
 * The bridge from Medusa's event bus to the journal: the events named in the plugin's `events`
 * option are written with the source `medusa`, so the journal shows `order.placed` next to what 1C
 * and the payment providers wrote about the same order.
 */

/** The source the bridge writes with. */
export const BUS_EVENTS_SOURCE = "medusa"

/** The source's name in Admin, a key of the translations below. */
export const BUS_EVENTS_LABEL = "eventLog.bus.source"

/** Texts of the catalog in every language of Medusa Admin, for Admin and for readers outside it. */
export const BUS_EVENTS_TRANSLATIONS: EventTranslations = BUS_EVENTS_TEXTS

/** What a store gets without `events`: rare events a merchant asks about, a few per order. */
export const DEFAULT_BUS_EVENTS = [
  "order.placed",
  "order.canceled",
  "order.completed",
  "order.fulfillment_created",
  "order.return_requested",
  "payment.captured",
  "payment.refunded",
] as const

/**
 * Every event Medusa's core flows emit (`@medusajs/utils`, 2.22.1), for `order.*` in the option.
 * Names missing in another Medusa version are subscribed to anyway and simply never come.
 */
export const CORE_BUS_EVENTS = [
  "cart.created", "cart.updated", "cart.customer_updated", "cart.region_updated", "cart.customer_transferred",
  "customer.created", "customer.updated", "customer.deleted",
  "order.updated", "order.placed", "order.canceled", "order.completed", "order.archived",
  "order.fulfillment_created", "order.fulfillment_canceled", "order.return_requested", "order.return_received",
  "order.claim_created", "order.exchange_created", "order.transfer_requested",
  "order-edit.requested", "order-edit.confirmed", "order-edit.canceled",
  "sales-channel.created", "sales-channel.updated", "sales-channel.deleted",
  "product-category.created", "product-category.updated", "product-category.deleted",
  "product-collection.created", "product-collection.updated", "product-collection.deleted",
  "product-variant.created", "product-variant.updated", "product-variant.deleted",
  "product.created", "product.updated", "product.deleted",
  "product-type.created", "product-type.updated", "product-type.deleted",
  "product-tag.created", "product-tag.updated", "product-tag.deleted",
  "product-option.created", "product-option.updated", "product-option.deleted",
  "product-option-value.updated", "product-option-value.deleted",
  "price-list.created", "price-list.updated", "price-list.deleted",
  "price-list.prices_added", "price-list.prices_updated", "price-list.prices_removed",
  "region.created", "region.updated", "region.deleted",
  "shipment.created", "delivery.created",
  "shipping-option-type.created", "shipping-option-type.updated", "shipping-option-type.deleted",
  "shipping-option.created", "shipping-option.updated", "shipping-option.deleted",
  "payment.captured", "payment.refunded",
  "translation.created", "translation.updated", "translation.deleted",
  "inventory-item.created", "inventory-item.updated", "inventory-item.deleted",
  "inventory-level.created", "inventory-level.updated", "inventory-level.deleted",
  "reservation-item.created", "reservation-item.updated", "reservation-item.deleted",
] as const

/**
 * Never written, whatever the option says: a password reset carries its token, a verification the
 * address it goes to, a webhook its body. Users and invites are access to Admin, a question for an
 * audit log, not for the journal.
 */
const DENIED = [/^auth\./, /^payment\.webhook_received$/, /^user\./, /^invite\./]

const EVENT_NAME = /^[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+$/
const AREA_PATTERN = /^([a-z][a-z0-9_-]*)\.\*$/

/** The plugin option: a list of names and `<area>.*`, `true` for the default list, `false` to turn the bridge off. */
export type BusEventsOption = boolean | readonly string[]

/**
 * The events to subscribe to, from the option. Problems are reported through `warn` and the entry
 * is dropped: a typo in the list must not stop the store from starting.
 */
export function resolveBusEvents(option: unknown, warn: (message: string) => void = () => {}): string[] {
  if (option === undefined || option === null || option === true) return [...DEFAULT_BUS_EVENTS]
  if (option === false) return []
  if (!Array.isArray(option)) {
    warn(`the events option must be a list of event names, true or false; the default list is used`)
    return [...DEFAULT_BUS_EVENTS]
  }
  const out = new Set<string>()
  for (const entry of option) {
    if (typeof entry !== "string") {
      warn(`events: ${JSON.stringify(entry)} is not an event name, skipped`)
      continue
    }
    if (entry === "*") {
      warn(`events: "*" would write every event of the store, skipped; list the events or areas instead`)
      continue
    }
    const area = AREA_PATTERN.exec(entry)?.[1]
    if (area) {
      const names = CORE_BUS_EVENTS.filter((name) => name.startsWith(`${area}.`) && !denied(name))
      if (!names.length) warn(`events: "${entry}" matches no event Medusa emits, skipped; list your own events by name`)
      names.forEach((name) => out.add(name))
      continue
    }
    if (!EVENT_NAME.test(entry)) {
      warn(`events: "${entry}" is not an event name, skipped`)
      continue
    }
    if (denied(entry)) {
      warn(`events: "${entry}" is never written to the event log, skipped`)
      continue
    }
    out.add(entry)
  }
  return [...out]
}

function denied(name: string): boolean {
  return DENIED.some((rule) => rule.test(name))
}

/** The id key of an event's `id`: `order.placed` → `order_id`, `shipment.created` → `fulfillment_id`. */
export function idKey(name: string): string {
  const area = name.slice(0, name.indexOf("."))
  if (area === "shipment" || area === "delivery") return "fulfillment_id"
  if (area === "order-edit") return "order_id"
  return `${area.replace(/-/g, "_")}_id`
}

/**
 * The event's data as attributes: `id` under the key of what it is, the rest as it came. A value
 * that is not an object becomes `{ value }`.
 */
export function busEventAttributes(name: string, data: unknown): Record<string, unknown> {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data === undefined ? {} : { value: data }
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (key === "id") out[idKey(name)] = value
    else if (key === "actions" && Array.isArray(value)) out.actions = value.length
    else out[key] = value
  }
  return out
}

/** `order-edit.confirmed` → `order_edit_confirmed`, the key of the event's texts. */
export const textKey = (name: string) => name.replace(/[.-]/g, "_")

const K = "eventLog.bus"
const label = (key: string) => `${K}.attributes.${key}`

const ATTRIBUTES = {
  order_id: { type: "entity", entity: "order", facet: true, label: label("order_id") },
  display_id: { type: "text", label: label("display_id") },
  payment_id: { type: "code", label: label("payment_id") },
  amount: { type: "number", label: label("amount") },
  currency_code: { type: "code", label: label("currency_code") },
  provider_id: { type: "code", facet: true, label: label("provider_id") },
  fulfillment_id: { type: "code", label: label("fulfillment_id") },
  return_id: { type: "code", label: label("return_id") },
  claim_id: { type: "code", label: label("claim_id") },
  exchange_id: { type: "code", label: label("exchange_id") },
  order_change_id: { type: "code", label: label("order_change_id") },
  customer_id: { type: "entity", entity: "customer", facet: true, label: label("customer_id") },
  no_notification: { type: "boolean", label: label("no_notification") },
  actions: { type: "count", label: label("actions") },
  event_group_id: { type: "code", label: label("event_group_id") },
} satisfies Record<string, EventAttributeDef>

type AttributeKey = keyof typeof ATTRIBUTES

const ORDER: AttributeKey[] = ["order_id", "display_id", "event_group_id"]
const PAYMENT: AttributeKey[] = ["payment_id", "amount", "currency_code", "provider_id", ...ORDER]

/** Events with texts, and the attributes each one carries. Others are written as they come. */
const DECLARED: Record<string, AttributeKey[]> = {
  "order.placed": ORDER,
  "order.canceled": ORDER,
  "order.completed": ORDER,
  "order.archived": ORDER,
  "order.updated": ORDER,
  "order.fulfillment_created": ["fulfillment_id", "no_notification", ...ORDER],
  "order.fulfillment_canceled": ["fulfillment_id", "no_notification", ...ORDER],
  "order.return_requested": ["return_id", ...ORDER],
  "order.return_received": ["return_id", ...ORDER],
  "order.claim_created": ["claim_id", ...ORDER],
  "order.exchange_created": ["exchange_id", ...ORDER],
  "order.transfer_requested": ["order_change_id", ...ORDER],
  "order-edit.requested": ["actions", ...ORDER],
  "order-edit.confirmed": ["actions", ...ORDER],
  "order-edit.canceled": ["actions", ...ORDER],
  "payment.captured": PAYMENT,
  "payment.refunded": PAYMENT,
  "shipment.created": ["fulfillment_id", "no_notification", ...ORDER],
  "delivery.created": ["fulfillment_id", ...ORDER],
  "customer.created": ["customer_id", "event_group_id"],
  "customer.deleted": ["customer_id", "event_group_id"],
}

/**
 * The catalog of the source `medusa`: every event the bridge knows, not only the ones a store
 * picked, so it is the same in every store with this version of the plugin and Gorgo keeps it once.
 * Only ever grows: the names belong to Medusa, and old records keep their texts.
 */
export const BUS_EVENTS_CATALOG: EventCatalog = Object.fromEntries(
  Object.entries(DECLARED).map(([name, keys]) => [
    name,
    {
      label: `${K}.events.${textKey(name)}.label`,
      message: `${K}.events.${textKey(name)}.message`,
      level: "info",
      attributes: Object.fromEntries(keys.map((key) => [key, ATTRIBUTES[key]])),
    },
  ])
)

/** The English message, from the same texts Admin reads, for readers without the catalog. */
export function busEventMessage(name: string, attributes: Record<string, unknown>): string {
  const events = (BUS_EVENTS_TEXTS.en as { eventLog: { bus: { events: Record<string, { message?: string }> } } }).eventLog.bus.events
  const template = events[textKey(name)]?.message
  if (!template) return name
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const value = attributes[key]
    return value === undefined || value === null ? "" : String(value)
  })
}
