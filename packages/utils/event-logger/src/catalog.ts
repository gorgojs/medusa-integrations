import type { LogLevel as EventLevel } from "./types"

/**
 * The event catalog: what a writer declares about its events so that a reader can show them.
 *
 * Writing stays free: an event without a declaration is still stored and still shown, as its raw
 * message and attributes. A declaration adds what the raw data cannot say on its own — a readable
 * name and message, what each attribute means and how to render it, and which attributes may be
 * filtered on. This package knows nothing about who reads the catalog; labels and messages are
 * i18n keys the reader resolves.
 */

/** How an attribute value is rendered, and which value it holds. */
export type EventAttributeType =
  /** A whole number of things: created, skipped, orders. */
  | "count"
  /** Any other number. */
  | "number"
  /** Milliseconds. */
  | "duration"
  /** A size in bytes. */
  | "bytes"
  | "boolean"
  /** Free text, such as an error message. */
  | "text"
  /** A short machine value: a status, a reason, a file name, an SKU. */
  | "code"
  /** A list of short values; `of` says how each item is rendered. */
  | "list"
  /** An id of a store entity; `entity` says which, so a reader can link to it. */
  | "entity"
  | "url"
  /** Anything else, rendered as JSON. */
  | "json"

/** Store entities a reader may link an `entity` attribute to. */
export type EventEntityKind =
  | "order"
  | "product"
  | "customer"
  | "collection"
  | "category"
  | "region"
  | "sales_channel"
  | "stock_location"

export type EventAttributeDef = {
  type: EventAttributeType
  /** i18n key of the attribute's name. Without it a reader shows the key itself. */
  label?: string
  /** May be filtered on. Only `count`, `number`, `duration`, `bytes`, `boolean`, `code` and `entity`. */
  facet?: boolean
  /** For `entity`: which entity the id belongs to. */
  entity?: EventEntityKind
  /** For `list`: how each item is rendered. Defaults to `code`. */
  of?: Exclude<EventAttributeType, "list" | "json">
  /**
   * For `code`, and for a `list` of codes: i18n key per known value, e.g. `{ catalog: "…type.catalog" }`.
   * A value missing here is shown as written. A facet with values is offered as a choice.
   */
  values?: Record<string, string>
}

export type EventDef = {
  /** i18n key of the event's name, e.g. "Catalog imported". */
  label?: string
  /**
   * i18n key of the message. The reader interpolates the event's attributes into it
   * (`{{created}}`), and falls back to the message the writer stored.
   */
  message?: string
  /** The level the event is usually written at. Documentation only: the writer still sets it. */
  level?: EventLevel
  attributes?: Record<string, EventAttributeDef>
}

/** Event name → declaration. Names are `<area>.<action>` in the past tense. */
export type EventCatalog = Record<string, EventDef>

/** Attribute types that can be compared with `>`, `<` and ranges. */
export const NUMERIC_ATTRIBUTE_TYPES: readonly EventAttributeType[] = ["count", "number", "duration", "bytes"]

/** Attribute types a filter may use: scalars with a small or meaningful set of values. */
export const FACET_ATTRIBUTE_TYPES: readonly EventAttributeType[] = [
  ...NUMERIC_ATTRIBUTE_TYPES,
  "boolean",
  "code",
  "entity",
]

// Hyphens too: Medusa names its own events so, e.g. `order-edit.confirmed`.
const EVENT_NAME = /^[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+$/
const ATTRIBUTE_KEY = /^[a-z][a-z0-9_]*$/

/**
 * Declare a catalog. Checks it when the module loads, so a typo fails at startup rather than as
 * a blank cell in Admin, and keeps the literal types for the typed writer.
 */
export function defineEvents<const C extends EventCatalog>(catalog: C): C {
  for (const [name, def] of Object.entries(catalog)) {
    if (!EVENT_NAME.test(name)) {
      throw new Error(`Event "${name}" must be named <area>.<action> in lowercase, e.g. "exchange.catalog.imported"`)
    }
    for (const [key, attr] of Object.entries(def.attributes ?? {})) {
      if (!ATTRIBUTE_KEY.test(key)) {
        throw new Error(`Attribute "${key}" of event "${name}" must be snake_case`)
      }
      if (attr.facet && !FACET_ATTRIBUTE_TYPES.includes(attr.type)) {
        throw new Error(`Attribute "${key}" of event "${name}" is a ${attr.type} and cannot be a facet`)
      }
      if (attr.values && attr.type !== "code" && !(attr.type === "list" && (attr.of ?? "code") === "code")) {
        throw new Error(`Attribute "${key}" of event "${name}" is a ${attr.type} and cannot list \`values\``)
      }
      if (attr.type === "entity" && !attr.entity) {
        throw new Error(`Attribute "${key}" of event "${name}" is an entity and needs \`entity\``)
      }
    }
  }
  // One facet key, one type: a filter on `count` must mean the same thing for every event.
  catalogFacets(catalog)
  return catalog
}

/** Distributes over a union, so an attribute typed only as `EventAttributeDef` takes any of the values. */
type ValueOfType<T extends EventAttributeType> = T extends "count" | "number" | "duration" | "bytes"
  ? number
  : T extends "boolean"
    ? boolean
    : T extends "list"
      ? readonly (string | number)[]
      : T extends "json"
        ? unknown
        : string

type ValueOf<A extends EventAttributeDef> = ValueOfType<A["type"]>

/**
 * The attributes a declared event takes. Declared keys are typed and optional; undeclared ones are
 * still allowed, because a catalog grows after the code that writes the event.
 */
export type EventAttributes<D extends EventDef> = (D["attributes"] extends Record<string, EventAttributeDef>
  ? { [K in keyof D["attributes"]]?: ValueOf<D["attributes"][K]> | null }
  : {}) &
  Record<string, unknown>

/** Facet attributes of a catalog, `attribute key → type`. Two events declaring one key differently is a conflict. */
export function catalogFacets(catalog: EventCatalog): Record<string, EventAttributeType> {
  const facets: Record<string, EventAttributeType> = {}
  for (const [name, def] of Object.entries(catalog)) {
    for (const [key, attr] of Object.entries(def.attributes ?? {})) {
      if (!attr.facet) continue
      if (facets[key] && facets[key] !== attr.type) {
        throw new Error(`Facet "${key}" is a ${facets[key]} elsewhere and a ${attr.type} in "${name}"`)
      }
      facets[key] = attr.type
    }
  }
  return facets
}

/**
 * Facet attributes over several catalogs, `attribute key → type`. Unlike `catalogFacets`, a key two
 * catalogs declare with different types is left out instead of thrown on: the catalogs come from
 * different plugins, and a filter on that key would mean two things.
 */
export function mergeFacets(catalogs: Record<string, EventCatalog>): Record<string, EventAttributeType> {
  const facets: Record<string, EventAttributeType> = {}
  const conflicting = new Set<string>()
  for (const catalog of Object.values(catalogs)) {
    for (const def of Object.values(catalog)) {
      for (const [key, attr] of Object.entries(def.attributes ?? {})) {
        if (!attr.facet) continue
        if (facets[key] && facets[key] !== attr.type) conflicting.add(key)
        facets[key] = attr.type
      }
    }
  }
  for (const key of conflicting) delete facets[key]
  return facets
}
