/** Shows a field in the Admin only while another setting has the given value. */
export type FeedVisibleWhen = { field: string; equals: string | number | boolean }

type FeedOptionBase = {
  /** Translation key. */
  label: string
  hint?: string
  placeholder?: string
  /** A feed is not generated until every required setting is filled in. */
  required?: boolean
  visibleWhen?: FeedVisibleWhen
}

export type FeedStringOption = FeedOptionBase & {
  type: "string"
  default?: string
  minLength?: number
  maxLength?: number
  pattern?: string
}
export type FeedUrlOption = FeedOptionBase & {
  type: "url"
  default?: string
  /** Allowed schemes, e.g. `["https"]`. */
  protocols?: string[]
}
export type FeedNumberOption = FeedOptionBase & {
  type: "number"
  default?: number
  min?: number
  max?: number
  int?: boolean
}
export type FeedBooleanOption = FeedOptionBase & {
  type: "boolean"
  default?: boolean
}
export type FeedEnumOption<V extends string | number = string> = FeedOptionBase & {
  type: "enum"
  values: readonly V[]
  /** Translation key per value. */
  valueLabels?: Partial<Record<V, string>>
  default?: V
}
/** A record of the store, picked from a list in the Admin and stored by its id or code. */
export type FeedEntityOption = FeedOptionBase & {
  type: "entity"
  entity: "sales_channel" | "currency"
}

/**
 * One setting of a feed. Except `entity`, the shapes are those of `OptionDef`
 * in `@gorgo/medusa-integration`, so one descriptor serves both modules.
 */
export type FeedOptionDef =
  | FeedStringOption
  | FeedUrlOption
  | FeedNumberOption
  | FeedBooleanOption
  | FeedEnumOption<string>
  | FeedEnumOption<number>
  | FeedEntityOption
