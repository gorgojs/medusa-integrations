// The event catalog lives in `@gorgo/event-logger`, which writers depend on without this plugin.
export {
  catalogFacets,
  defineEvents,
  FACET_ATTRIBUTE_TYPES,
  mergeFacets,
  NUMERIC_ATTRIBUTE_TYPES,
} from "@gorgo/event-logger"
export type {
  EventAttributeDef,
  EventAttributes,
  EventAttributeType,
  EventCatalog,
  EventDef,
  EventEntityKind,
} from "@gorgo/event-logger"
