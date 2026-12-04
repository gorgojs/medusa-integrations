import { configManager } from "@medusajs/framework/config"
import { logger } from "@medusajs/framework/logger"
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  BUS_EVENTS_SOURCE,
  busEventAttributes,
  busEventMessage,
  resolveBusEvents,
} from "../lib/bus-events"
import { EVENT_LOG_MODULE } from "../modules/event-log"
import type { LogEventInput } from "../types"

const PACKAGE_NAME = "@gorgo/medusa-event-log"

/**
 * The plugin's `events` option. Medusa hands plugin options to its modules but not to its
 * subscribers, and the list must be known when this file is imported, so it is read from the config.
 */
function busEventsOption(): unknown {
  try {
    const plugins = (configManager.config?.plugins ?? []) as unknown[]
    for (const plugin of plugins) {
      if (typeof plugin === "object" && plugin && (plugin as { resolve?: unknown }).resolve === PACKAGE_NAME) {
        return ((plugin as { options?: Record<string, unknown> }).options ?? {}).events
      }
    }
  } catch {
    // No config to read: the default list.
  }
  return undefined
}

const EVENTS = resolveBusEvents(busEventsOption(), (message) => logger.warn(`[gorgo-event-log] ${message}`))

type Query = { graph: (q: { entity: string; fields: string[]; filters: Record<string, unknown> }) => Promise<{ data: any[] }> }

/**
 * What the event's own data does not say and a merchant asks first: the number of the order a
 * payment or a shipment belongs to, the amount and the provider of a payment. One query per event,
 * and the event is written without these when it fails.
 */
async function enrich(name: string, attributes: Record<string, unknown>, query: Query | undefined): Promise<void> {
  if (!query) return
  try {
    if (name.startsWith("payment.") && typeof attributes.payment_id === "string") {
      const { data } = await query.graph({
        entity: "payment",
        fields: [
          "amount",
          "currency_code",
          "provider_id",
          "refunds.amount",
          "refunds.created_at",
          "payment_collection.order.id",
          "payment_collection.order.display_id",
        ],
        filters: { id: attributes.payment_id },
      })
      const payment = data[0]
      if (payment) {
        // A refund names the amount refunded now, the latest of the payment's refunds.
        const refund =
          name === "payment.refunded"
            ? [...(payment.refunds ?? [])].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]
            : undefined
        attributes.amount ??= Number(refund ? refund.amount : payment.amount)
        attributes.currency_code ??= payment.currency_code?.toUpperCase()
        attributes.provider_id ??= payment.provider_id
        attributes.order_id ??= payment.payment_collection?.order?.id
        attributes.display_id ??= payment.payment_collection?.order?.display_id
      }
    } else if (typeof attributes.fulfillment_id === "string" && !attributes.order_id) {
      const { data } = await query.graph({
        entity: "fulfillment",
        fields: ["order.id", "order.display_id"],
        filters: { id: attributes.fulfillment_id },
      })
      attributes.order_id ??= data[0]?.order?.id
      attributes.display_id ??= data[0]?.order?.display_id
    }
    if (typeof attributes.order_id === "string" && attributes.display_id === undefined) {
      const { data } = await query.graph({ entity: "order", fields: ["display_id"], filters: { id: attributes.order_id } })
      attributes.display_id = data[0]?.display_id
    }
  } catch {
    // The event is still worth writing without its order.
  }
  if (attributes.display_id === undefined || attributes.display_id === null) {
    if (typeof attributes.order_id === "string") attributes.display_id = attributes.order_id
    else delete attributes.display_id
  } else {
    attributes.display_id = String(attributes.display_id)
  }
}

/**
 * Writes the events of Medusa's bus named in `events` to the journal, with the source `medusa`.
 * Only what reached the bus: the events of a workflow that failed are dropped by Medusa before they
 * get here. Never throws, so the bus never retries because of the journal.
 */
export default async function gorgoEventLogBusEvents({ event, container }: SubscriberArgs<unknown>) {
  try {
    const journal = container.resolve(EVENT_LOG_MODULE, { allowUnregistered: true }) as
      | { emit(event: LogEventInput): string | undefined }
      | undefined
    if (!journal) return
    const attributes = busEventAttributes(event.name, event.data)
    const groupId = (event.metadata as { eventGroupId?: unknown } | undefined)?.eventGroupId
    if (typeof groupId === "string") attributes.event_group_id = groupId
    await enrich(event.name, attributes, container.resolve(ContainerRegistrationKeys.QUERY, { allowUnregistered: true }) as Query | undefined)
    journal.emit({
      source: BUS_EVENTS_SOURCE,
      name: event.name,
      level: "info",
      message: busEventMessage(event.name, attributes),
      attributes,
    })
  } catch {
    // The journal never breaks the bus.
  }
}

export const config: SubscriberConfig = {
  // An empty list turns the bridge off; Medusa skips a subscriber without events.
  event: EVENTS,
  context: { subscriberId: "gorgo-event-log-bus-events" },
}
