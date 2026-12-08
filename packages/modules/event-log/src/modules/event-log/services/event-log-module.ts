import { MedusaService } from "@medusajs/framework/utils"
import { mergeFacets, type EventCatalog } from "../../../lib/journal/event-catalog"
import { sourceHash } from "../../../lib/journal/source-hash"
import { BUS_EVENTS_CATALOG, BUS_EVENTS_LABEL, BUS_EVENTS_SOURCE, BUS_EVENTS_TRANSLATIONS } from "../../../lib/bus-events"
import { packageInfo } from "@gorgo/event-logger"
import { EventLogSource } from "../models"
import type {
  EventLogSourceInfo,
  EventSourceMeta,
  EventTranslations,
  LogCountQuery,
  LogEvent,
  LogEventInput,
  LogHistogramBucket,
  LogHistogramQuery,
  LogQuery,
  LogQueryResult,
  LogSchema,
  LogStorageCheck,
  LogStorageState,
} from "../../../types"
import { EVENT_LOG_PROVIDER_SERVICE_KEY } from "../types"
import type EventLogProviderService from "./event-log-provider"
import type { EventLogListener } from "./event-log-provider"

type InjectedDependencies = { [EVENT_LOG_PROVIDER_SERVICE_KEY]: EventLogProviderService }

type StoredSources = { catalogs: Record<string, EventCatalog>; labels: Record<string, string>; infos: EventLogSourceInfo[] }

const PACKAGE = packageInfo(__dirname)

const isEmpty = (value: object | null | undefined) => !value || Object.keys(value).length === 0

/** How long the kept sources are reused before the next read; Admin asks for them on every list. */
const SOURCES_TTL_MS = 5_000

/**
 * The journal: writes go to every configured storage, reads come from the default one or the one
 * asked for. Resolved as `gorgoEventLog`.
 */
export default class EventLogModuleService extends MedusaService({ EventLogSource }) {
  protected readonly providers_: EventLogProviderService
  /** What was last written for each source, so the same catalog is not written again. */
  protected readonly saved_ = new Map<string, string>()
  /** Writes of sources not finished yet, one chain per source so two never race. */
  protected readonly saving_ = new Map<string, Promise<void>>()
  protected stored_: { value: StoredSources; expiresAt: number } | undefined

  constructor(dependencies: InjectedDependencies) {
    // @ts-ignore MedusaService takes the container and the module declaration as they came.
    super(...arguments)
    this.providers_ = dependencies[EVENT_LOG_PROVIDER_SERVICE_KEY]
    // The sources read back from the database are already there.
    this.providers_.onSource((info) => this.keepSource(info), { stored: false })
    // Medusa's events, written by the bridge in `subscribers/bus-events.ts`. Known in every
    // process, the bridge on or off, so records it wrote earlier keep their texts.
    this.providers_.registerCatalog(BUS_EVENTS_SOURCE, BUS_EVENTS_CATALOG, {
      label: BUS_EVENTS_LABEL,
      translations: BUS_EVENTS_TRANSLATIONS,
      ...(PACKAGE ? { package: PACKAGE } : {}),
    })
  }

  /**
   * Writes what this process learned about a source to the database, for Admin to know it after a
   * restart and in the other processes, and for the storages to hear of it after a restart. In the
   * background: a writer never waits for it.
   */
  protected keepSource(info: EventLogSourceInfo): void {
    const previous = this.saving_.get(info.source) ?? Promise.resolve()
    const next = previous
      .then(() => this.saveSource(info))
      .catch(() => {
        // Not kept this time; the next process that writes for this source tries again.
      })
      .finally(() => {
        if (this.saving_.get(info.source) === next) this.saving_.delete(info.source)
      })
    this.saving_.set(info.source, next)
  }

  protected async saveSource(info: EventLogSourceInfo): Promise<void> {
    const { source, catalog, label, translations, package: pkg, hash } = info
    const wanted = JSON.stringify({ hash, label, pkg })
    if (this.saved_.get(source) === wanted) return

    const [existing] = await this.listEventLogSources({ source }, { take: 1 })
    // A writer that gives only a name keeps the catalog and the translations another writer of the
    // source gave; the journal hands over what it merged, so this is for rows of other processes.
    const data = {
      catalog: !isEmpty(catalog) ? catalog : ((existing?.catalog as EventCatalog | undefined) ?? {}),
      translations: !isEmpty(translations) ? translations! : ((existing?.translations as EventTranslations | undefined) ?? {}),
      label: label ?? existing?.label ?? null,
      package_name: pkg?.name ?? existing?.package_name ?? null,
      package_version: pkg?.version ?? existing?.package_version ?? null,
      hash: !isEmpty(catalog) || !isEmpty(translations) || !existing?.hash ? hash : existing.hash,
    }
    if (!existing) {
      try {
        await this.createEventLogSources({ source, ...data })
      } catch {
        // Another process kept it first; write over its row.
        const [row] = await this.listEventLogSources({ source }, { take: 1 })
        if (row) await this.updateEventLogSources({ id: row.id, ...data })
      }
    } else if (
      existing.hash !== data.hash ||
      existing.label !== data.label ||
      existing.package_name !== data.package_name ||
      existing.package_version !== data.package_version ||
      // Rows kept before the hash existed.
      JSON.stringify(existing.catalog) !== JSON.stringify(data.catalog)
    ) {
      await this.updateEventLogSources({ id: existing.id, ...data })
    }
    this.saved_.set(source, wanted)
    this.stored_ = undefined
  }

  /** The sources kept in the database, by every process that ever wrote. Empty when it cannot be read. */
  protected async storedSources(): Promise<StoredSources> {
    if (this.stored_ && this.stored_.expiresAt > Date.now()) return this.stored_.value
    const value: StoredSources = { catalogs: {}, labels: {}, infos: [] }
    try {
      const rows = await this.listEventLogSources({}, { take: 1000 })
      for (const row of rows) {
        const catalog = (row.catalog ?? {}) as EventCatalog
        const translations = isEmpty(row.translations) ? undefined : (row.translations as EventTranslations)
        if (!isEmpty(catalog)) value.catalogs[row.source] = catalog
        if (row.label) value.labels[row.source] = row.label
        const info: EventLogSourceInfo = {
          source: row.source,
          catalog,
          hash: row.hash ?? "",
        }
        if (row.label) info.label = row.label
        if (translations) info.translations = translations
        if (row.package_name && row.package_version) info.package = { name: row.package_name, version: row.package_version }
        value.infos.push(info)
      }
      this.stored_ = { value, expiresAt: Date.now() + SOURCES_TTL_MS }
    } catch {
      // Admin then knows only the sources of this process, as before they were kept.
    }
    return value
  }

  /** Queues an event for every storage and returns its id. Never throws, never waits for the network. */
  emit(event: LogEventInput): string | undefined {
    return this.providers_.emit(event)
  }

  /** Every event written from now on in this process, as it is written. See `EventLogProviderService.subscribe`. */
  subscribe(listener: EventLogListener): (() => void) | undefined {
    return this.providers_.subscribe(listener)
  }

  query(query: LogQuery, storageId?: string): Promise<LogQueryResult> {
    return this.providers_.query(query, storageId)
  }

  count(query: LogCountQuery, storageId?: string): Promise<number | null> {
    return this.providers_.count(query, storageId)
  }

  histogram(query: LogHistogramQuery, storageId?: string): Promise<LogHistogramBucket[] | null> {
    return this.providers_.histogram(query, storageId)
  }

  get(id: string, storageId?: string): Promise<LogEvent | null> {
    return this.providers_.get(id, storageId)
  }

  listStorages(): LogStorageState[] {
    return this.providers_.listStorages()
  }

  testStorage(storageId: string): Promise<LogStorageCheck> {
    return this.providers_.testStorage(storageId)
  }

  registerCatalog(source: string, catalog: EventCatalog, meta?: EventSourceMeta): void {
    this.providers_.registerCatalog(source, catalog, meta)
  }

  /**
   * Catalogs of every source: the ones kept from earlier and from other processes, the ones this
   * process's writers registered (newer, so they win), and the ones passed in (from the integration
   * module).
   */
  async schema(extra: Record<string, EventCatalog> = {}): Promise<LogSchema> {
    const stored = await this.storedSources()
    const catalogs = { ...stored.catalogs, ...this.providers_.listCatalogs(), ...extra }
    return { catalogs, facets: mergeFacets(catalogs), labels: { ...stored.labels, ...this.providers_.listLabels() } }
  }

  /** Events written while no storage was configured, for the "not configured" banner. */
  unstoredCount(): number {
    return this.providers_.unstored
  }

  /** Sends every queued event to its storages and finishes keeping the sources. */
  async flush(): Promise<void> {
    await Promise.all([this.providers_.flush(), ...this.saving_.values()])
  }

  /**
   * Tells the storages about the sources kept from earlier runs, so one that sends them elsewhere
   * does not wait for a lazily created provider's first write after a restart.
   */
  async rememberStoredSources(): Promise<void> {
    try {
      const infos = (await this.storedSources()).infos
      for (const info of infos) {
        // The hash names the content, so it is taken from the content: a row kept before the hash
        // existed, or by a build that hashed differently, gets the right one and writes it back.
        // A storage that hands the content on under a stale hash would be refused.
        const hash = sourceHash(info)
        if (info.hash === hash) continue
        info.hash = hash
        this.keepSource(info)
      }
      this.providers_.rememberStored(infos)
    } catch {
      // The storages hear of each source when it is next written.
    }
  }

  __hooks = {
    onApplicationStart: async () => {
      await this.rememberStoredSources()
    },
    onApplicationPrepareShutdown: async () => {
      await this.flush()
    },
    onApplicationShutdown: async () => {
      await this.providers_.shutdown()
    },
  }
}
