import type { MedusaRequest } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { NUMERIC_ATTRIBUTE_TYPES, type EventAttributeType, type EventCatalog } from "../../../lib/journal/event-catalog"
import { EVENT_LOG_MODULE } from "../../../modules/event-log"
import type { EventLogModuleService } from "../../../modules/event-log/services"
import { EventLogStorageUnavailable } from "../../../modules/event-log/utils"
import type { LogFacetFilter, LogOrderField, LogQuery, LogSchema } from "../../../types"
import type { AdminEventLogState } from "../../../types"
import type { AdminGetEventLogParamsType } from "./validators"

export const DEFAULT_LOG_LIMIT = 20

export function eventLogService(req: MedusaRequest): EventLogModuleService {
  return req.scope.resolve<EventLogModuleService>(EVENT_LOG_MODULE)
}

/**
 * Catalogs of every source: the ones registered through `getEventLogger`, and the integration
 * module's, asked for by name so this package does not depend on it.
 */
export async function readSchema(req: MedusaRequest): Promise<LogSchema> {
  let integrations: Record<string, EventCatalog> = {}
  try {
    const integration = req.scope.resolve<{ listEventCatalogs?: () => Record<string, EventCatalog> }>(
      "integration",
      { allowUnregistered: true }
    )
    if (typeof integration?.listEventCatalogs === "function") integrations = integration.listEventCatalogs()
  } catch {
    // An integration module that cannot list its catalogs leaves its events shown as written.
  }
  return eventLogService(req).schema(integrations)
}

const RANGE_OPS = { gt: ">", gte: ">=", lt: "<", lte: "<=" } as const

/**
 * `attr` filters as facet filters. Only declared facets pass, so the browser cannot filter on, or
 * probe, an attribute nobody meant to be searchable; ranges only on numeric ones.
 */
export function toFacetFilters(
  attr: AdminGetEventLogParamsType["attr"],
  facets: Record<string, EventAttributeType>
): LogFacetFilter[] {
  const filters: LogFacetFilter[] = []
  for (const [key, value] of Object.entries(attr ?? {})) {
    const type = facets[key]
    if (!type) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `Attribute "${key}" cannot be filtered on`)
    }
    if (typeof value === "string" || Array.isArray(value)) {
      const values = (Array.isArray(value) ? value : [value]).filter((v) => v !== "")
      if (values.length === 1) filters.push({ key, op: "=", value: values[0] })
      else if (values.length) filters.push({ key, op: "in", value: values })
      continue
    }
    if (!NUMERIC_ATTRIBUTE_TYPES.includes(type)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `Attribute "${key}" is not a number and takes no range`)
    }
    for (const op of Object.keys(RANGE_OPS) as (keyof typeof RANGE_OPS)[]) {
      if (value[op] !== undefined) filters.push({ key, op: RANGE_OPS[op], value: value[op]! })
    }
  }
  return filters
}

export function toLogQuery(params: AdminGetEventLogParamsType, facets: Record<string, EventAttributeType>): LogQuery {
  return {
    source: params.source,
    level: params.level,
    event: params.event,
    runId: params.run_id,
    instance: params.instance,
    finished: params.finished,
    text: params.q,
    facets: toFacetFilters(params.attr, facets),
    from: params.start ? new Date(params.start) : undefined,
    to: params.end ? new Date(params.end) : undefined,
    limit: params.limit ?? DEFAULT_LOG_LIMIT,
    cursor: params.cursor,
    order: params.order
      ? { field: params.order.replace(/^-/, "") as LogOrderField, desc: params.order.startsWith("-") }
      : undefined,
    offset: params.offset,
  }
}

type Query = { graph: (q: { entity: string; fields: string[]; filters: Record<string, unknown> }) => Promise<{ data: any[] }> }

const ids = (values: unknown[]): string[] => [...new Set(values.filter((v): v is string => typeof v === "string" && v !== ""))]

/**
 * `related` as filters of which any one may match. The tie to the order is made when reading, not
 * when writing: a payment plugin knows the payment session and never the order, the bridge of
 * Medusa's events writes `order_id`, 1C lists the orders of an exchange in `order_ids`. So the
 * order's cart, payment sessions, payments, fulfillments and returns are read here, one query, and
 * each is looked for under its own key. An order that is gone still finds what was written with its id.
 */
export async function relatedFacets(req: MedusaRequest, related: string | undefined): Promise<LogFacetFilter[] | undefined> {
  if (!related) return undefined
  const [kind, id] = related.split(":")
  if (kind !== "order" || !id) return undefined

  const facets: LogFacetFilter[] = [
    { key: "order_id", op: "=", value: id },
    { key: "order_ids", op: "has", value: id },
  ]
  try {
    const query = req.scope.resolve<Query>(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "order",
      fields: [
        "id",
        "cart.id",
        "payment_collections.payment_sessions.id",
        "payment_collections.payments.id",
        "fulfillments.id",
        "returns.id",
      ],
      filters: { id },
    })
    const order = data[0]
    if (order) {
      const collections: any[] = order.payment_collections ?? []
      const add = (key: string, values: unknown[]) => {
        const list = ids(values)
        if (list.length) facets.push({ key, op: "in", value: list })
      }
      add("cart_id", [order.cart?.id])
      add("payment_session_id", collections.flatMap((c) => (c?.payment_sessions ?? []).map((s: any) => s?.id)))
      add("payment_id", collections.flatMap((c) => (c?.payments ?? []).map((p: any) => p?.id)))
      add("fulfillment_id", (order.fulfillments ?? []).map((f: any) => f?.id))
      add("return_id", (order.returns ?? []).map((r: any) => r?.id))
    }
  } catch {
    // Without the order's links its own events still show.
  }
  return facets
}

/** The query of a read: the filters of `params`, and the history of an entity when asked for one. */
export async function readLogQuery(req: MedusaRequest, params: AdminGetEventLogParamsType): Promise<LogQuery> {
  const [schema, anyFacets] = await Promise.all([readSchema(req), relatedFacets(req, params.related)])
  // Validates `attr` against the declared facets first: a bad filter is a 400 even without a storage.
  return { ...toLogQuery(params, schema.facets), anyFacets }
}

/** A storage that could not answer, as the state Admin explains. Anything else is a real error. */
export function unavailableState(error: unknown): AdminEventLogState | undefined {
  if (error instanceof EventLogStorageUnavailable) return error.reason
  // Errors from another copy of the class (a second install) still carry the name.
  if (error instanceof Error && error.name === "EventLogStorageUnavailable") {
    return (error as EventLogStorageUnavailable).reason ?? "unreachable"
  }
  return undefined
}
