import { useQuery } from "@tanstack/react-query"
import { useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"
import type { EventAttributeDef, EventDef } from "../../lib/journal/event-catalog"
import { sdk } from "./sdk"
import { EVENT_LOG_QUERY_KEY } from "./event-log"
import type { AdminLogSchemaResponse } from "../../types/http"
import type { LogEvent } from "../../types"

/** The event catalogs of every source. They only change on a deploy, so they are kept long. */
export function useLogSchema() {
  return useQuery({
    queryKey: [EVENT_LOG_QUERY_KEY, "schema"],
    queryFn: () => sdk.client.fetch<AdminLogSchemaResponse>("/admin/event-log/schema"),
    staleTime: 5 * 60_000,
  })
}

export type PresentedAttribute = {
  key: string
  /** Translated name, or the key when the catalog has none. */
  label: string
  value: unknown
  /** Absent for an attribute the catalog does not declare: it is shown as written. */
  def?: EventAttributeDef
}

export type EventOption = { value: string; label: string }

// Stable empties, so memos keyed on them do not rerun on every render before the schema loads.
const NO_CATAEVENT_LOG: AdminLogSchemaResponse["catalogs"] = {}
const NO_FACETS: AdminLogSchemaResponse["facets"] = {}

export type Translate = (key: string, options?: Record<string, unknown>) => string

/**
 * `t` of react-i18next as a plain function of a key and its values. Its own type has overloads a
 * function type cannot match, so the helpers that take a `t` take this.
 */
export function useTranslate(): Translate {
  const { t } = useTranslation()
  return useCallback((key, options) => String(t(key, options as never)), [t])
}

/** A code's label from the catalog's `values`, or the code itself. */
export function codeLabel(t: Translate, value: unknown, def?: EventAttributeDef): string {
  const key = typeof value === "string" || typeof value === "number" ? def?.values?.[String(value)] : undefined
  return key ? t(key, { defaultValue: String(value) }) : String(value)
}

/** A value as it goes into a translated message: codes by their labels, lists joined, objects as JSON. */
function messageParam(t: Translate, value: unknown, def?: EventAttributeDef): unknown {
  if (Array.isArray(value)) return value.map((item) => codeLabel(t, item, def)).join(", ")
  if (value !== null && typeof value === "object") return JSON.stringify(value)
  if (def?.values) return codeLabel(t, value, def)
  return value
}

/** Variables a message template uses: `{{created}}`, `{{ count }}`, `{{size, number}}`. */
function templateVariables(template: string): string[] {
  return [...template.matchAll(/{{\s*([\w.]+)/g)].map((match) => match[1])
}

/**
 * How Admin shows an event: by its catalog when its source declared one, as written otherwise.
 * The message is translated with the event's attributes, and falls back to the stored one, so a
 * missing key or an older event never shows a blank.
 */
export function useEventPresenter() {
  const t = useTranslate()
  const { data } = useLogSchema()

  const definition = useCallback(
    (event: Pick<LogEvent, "source" | "event">): EventDef | undefined =>
      event.source ? data?.catalogs[event.source]?.[event.event] : undefined,
    [data]
  )

  const label = useCallback(
    (event: Pick<LogEvent, "source" | "event">): string => {
      const def = definition(event)
      return def?.label ? t(def.label, { defaultValue: event.event }) : event.event
    },
    [definition, t]
  )

  const message = useCallback(
    (event: LogEvent): string => {
      const def = definition(event)
      if (!def?.message) return event.message
      const params: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(event.attributes ?? {})) {
        if (value !== undefined && value !== null) params[key] = messageParam(t, value, def.attributes?.[key])
      }
      // A status is a field, not an attribute; a message may still mention it.
      if (event.status) params.status = t(`eventLog.status.${event.status}`, { defaultValue: event.status })
      // An event written before an attribute existed, or without it, would leave a hole in the
      // sentence. The message the writer stored is complete, so it is the better fallback.
      const template = t(def.message, { ...params, skipInterpolation: true, defaultValue: "" })
      if (!template || templateVariables(template).some((name) => !(name in params))) return event.message
      return t(def.message, { ...params, defaultValue: event.message })
    },
    [definition, t]
  )

  /** Declared attributes first, in the catalog's order, then whatever else the event carries. */
  const attributes = useCallback(
    (event: LogEvent): PresentedAttribute[] => {
      const declared = definition(event)?.attributes ?? {}
      const values = event.attributes ?? {}
      const shown: PresentedAttribute[] = []
      for (const [key, def] of Object.entries(declared)) {
        if (values[key] === undefined || values[key] === null) continue
        shown.push({ key, def, value: values[key], label: def.label ? t(def.label, { defaultValue: key }) : key })
      }
      for (const [key, value] of Object.entries(values)) {
        if (key in declared) continue
        shown.push({ key, value, label: key })
      }
      return shown
    },
    [definition, t]
  )

  /** Every declared event, for the filter. One name declared by several sources is offered once. */
  const eventOptions = useMemo((): EventOption[] => {
    const options = new Map<string, string>()
    for (const catalog of Object.values(data?.catalogs ?? {})) {
      for (const [name, def] of Object.entries(catalog)) {
        if (!options.has(name)) options.set(name, def.label ? t(def.label, { defaultValue: name }) : name)
      }
    }
    return [...options].map(([value, text]) => ({ value, label: text })).sort((a, b) => a.label.localeCompare(b.label))
  }, [data, t])

  /** Translated name of a facet attribute, from the first catalog that labels it. */
  const facetLabel = useCallback(
    (key: string): string => {
      for (const catalog of Object.values(data?.catalogs ?? {})) {
        for (const def of Object.values(catalog)) {
          const label = def.attributes?.[key]?.label
          if (label) return t(label, { defaultValue: key })
        }
      }
      return key
    },
    [data, t]
  )

  /** Choices for a facet whose catalogs list `values`, merged over all catalogs; empty when none do. */
  const facetValues = useCallback(
    (key: string): EventOption[] => {
      const options = new Map<string, string>()
      for (const catalog of Object.values(data?.catalogs ?? {})) {
        for (const def of Object.values(catalog)) {
          const attr = def.attributes?.[key]
          for (const [value, labelKey] of Object.entries(attr?.values ?? {})) {
            if (!options.has(value)) options.set(value, t(labelKey, { defaultValue: value }))
          }
        }
      }
      return [...options].map(([value, text]) => ({ value, label: text }))
    },
    [data, t]
  )

  return {
    definition,
    label,
    message,
    attributes,
    eventOptions,
    catalogs: data?.catalogs ?? NO_CATAEVENT_LOG,
    facets: data?.facets ?? NO_FACETS,
    facetLabel,
    facetValues,
  }
}
