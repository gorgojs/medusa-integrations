import type { ModuleProvider } from "@medusajs/framework/types"
import type { LogLevel } from "@gorgo/event-logger"

/** Awilix list key under which every registered storage is collected. */
export const EventLogProviderRegistrationKey = "logs_providers"

/** Prefix of each storage's container key: `lgs_<id>`. */
export const EventLogProviderRegistrationPrefix = "lgs_"

/** Container key of the module's `EventLogProviderService`. */
export const EVENT_LOG_PROVIDER_SERVICE_KEY = "eventLogProviderService"

/** One storage as the loader registered it. */
export type EventLogProviderRegistration = {
  /** Container key `lgs_<id>`. */
  key: string
  /** The entry's `id` in `medusa-config.ts`, the name Admin knows the storage by. */
  id: string
  /** The provider class's `identifier`, e.g. `event-log-victorialogs`. */
  identifier: string
  isDefault: boolean
}

export type EventLogProviderEntry = ModuleProvider & {
  /** With several readable storages, the one Settings → Event log opens and the integration section reads. */
  is_default?: boolean
}

/** Which events the journal keeps, by level. */
export type EventLogLevelOptions = {
  /** The lowest level kept from any source. Defaults to `info`, so `debug` is dropped. */
  level?: LogLevel
  /**
   * The lowest level per source, over `level`: `{ "integration:1c": "debug" }` keeps everything
   * the 1C exchange writes while a problem is being found.
   */
  levels?: Record<string, LogLevel>
}

export type EventLogModuleOptions = EventLogLevelOptions & {
  /** Storages, each `{ resolve, id, options?, is_default? }`, like payment or analytics providers. */
  providers?: EventLogProviderEntry[]
  /**
   * Events of Medusa's bus to write with the source `medusa`: names, including your own
   * (`"brand.synced"`), and `<area>.*` for every core event of an area (`"order.*"`). Without it
   * a short default list of order and payment events; `false` turns the bridge off. Not a catalog:
   * what the events mean comes from the catalog of the source `medusa` the plugin ships.
   */
  events?: boolean | string[]
}
