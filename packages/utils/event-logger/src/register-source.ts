import type { EventCatalog } from "./catalog"
import { findJournal, sourceOf } from "./event-logger"
import type { EventSource } from "./source"
import { GORGO_EVENT_LOG_REGISTRY, type EventPackage, type EventSourceMeta, type EventTranslations } from "./types"

export type EventSourceRegistration<C extends EventCatalog = EventCatalog> = EventSource & {
  events?: C
  /** The source's name in Admin. An integration is named by its descriptor instead. */
  label?: string
  translations?: EventTranslations
  package?: EventPackage
  /** Where a malformed source is reported. Defaults to `console`. */
  logger?: { warn?: (message: string) => void }
}

/** A source registered before the journal started, waiting for it. */
export type PendingEventSource = { source: string; catalog: EventCatalog; meta?: EventSourceMeta }

/**
 * What sits under the registry's symbol until the journal publishes itself: no `emit`, so writers
 * do not take it for a journal, and the sources to hand over, the latest per source.
 */
type PendingSlot = { pending: Record<string, PendingEventSource> }

function slot(): PendingSlot | undefined {
  const value = (globalThis as Record<symbol, unknown>)[GORGO_EVENT_LOG_REGISTRY] as Partial<PendingSlot> | undefined
  return value && typeof value === "object" && value.pending && typeof value.pending === "object"
    ? (value as PendingSlot)
    : undefined
}

/**
 * Declares a source's catalog and translations when the package loads, before anything is written,
 * so the journal and Gorgo know the source from the start. Needs no container: the journal is found
 * for the process. Registered before the journal starts, the source waits for it. Never throws.
 *
 *   registerEventSource({ plugin: PACKAGE_NAME, label, events, translations, package: PACKAGE })
 */
export function registerEventSource<C extends EventCatalog = EventCatalog>(options: EventSourceRegistration<C>): void {
  try {
    const source = sourceOf(options, options.logger ?? console)
    const meta: EventSourceMeta = {}
    if (options.label) meta.label = options.label
    if (options.translations) meta.translations = options.translations
    if (options.package) meta.package = options.package
    const entry: PendingEventSource = {
      source,
      catalog: options.events ?? {},
      ...(Object.keys(meta).length ? { meta } : {}),
    }

    const journal = findJournal({})
    if (journal) {
      journal.registerCatalog(entry.source, entry.catalog, entry.meta)
      return
    }
    const global = globalThis as Record<symbol, unknown>
    const existing = slot()
    if (existing) existing.pending[source] = entry
    else if (global[GORGO_EVENT_LOG_REGISTRY] === undefined) global[GORGO_EVENT_LOG_REGISTRY] = { pending: { [source]: entry } }
  } catch {
    // A catalog nobody can take is no reason to fail the package that declares it.
  }
}

/** The sources registered before the journal started, emptied. For the journal's `publish()`. */
export function takePendingEventSources(): PendingEventSource[] {
  const existing = slot()
  if (!existing) return []
  const sources = Object.values(existing.pending)
  existing.pending = {}
  return sources
}
