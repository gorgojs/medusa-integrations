import { asFunction, asValue, Lifetime } from "@medusajs/framework/awilix"
import { moduleProviderLoader } from "@medusajs/framework/modules-sdk"
import type { LoaderOptions } from "@medusajs/framework/types"
import { LOG_LEVELS, type LogLevel } from "@gorgo/event-logger"
import EventLogProviderService from "../services/event-log-provider"
import {
  EVENT_LOG_PROVIDER_SERVICE_KEY,
  EventLogProviderRegistrationKey,
  EventLogProviderRegistrationPrefix,
  type EventLogLevelOptions,
  type EventLogModuleOptions,
  type EventLogProviderRegistration,
} from "../types"
import { trackStarted } from "./track-started"

/**
 * Picks the storage Admin reads from. One readable storage is the default by itself; several need
 * exactly one `is_default: true`. Anything else is a config error at start rather than a surprise
 * in Admin.
 */
export function checkDefaults(storages: { id: string; identifier: string; isDefault: boolean; readable: boolean }[]): void {
  const readable = storages.filter((s) => s.readable)
  for (const storage of storages.filter((s) => s.isDefault)) {
    if (!storage.readable) {
      throw new Error(`@gorgo/medusa-event-log: "${storage.id}" (${storage.identifier}) cannot be read from, so it cannot be is_default`)
    }
  }
  if (readable.length > 1 && readable.filter((s) => s.isDefault).length !== 1) {
    throw new Error(
      `@gorgo/medusa-event-log: ${readable.length} storages can be read from (${readable.map((s) => s.id).join(", ")}); mark exactly one with is_default: true`
    )
  }
}

/** `level` and `levels` as given, or a config error at start: a typo must not quietly keep `info`. */
export function checkLevels(options: EventLogLevelOptions | undefined): EventLogLevelOptions {
  const check = (level: unknown, where: string): LogLevel | undefined => {
    if (level === undefined) return undefined
    if (typeof level === "string" && (LOG_LEVELS as readonly string[]).includes(level)) return level as LogLevel
    throw new Error(`@gorgo/medusa-event-log: ${where} is ${JSON.stringify(level)}; use one of ${LOG_LEVELS.join(", ")}`)
  }
  const levels: Record<string, LogLevel> = {}
  for (const [source, level] of Object.entries(options?.levels ?? {})) levels[source] = check(level, `levels["${source}"]`)!
  return { level: check(options?.level, "level"), levels }
}

/** Hands every source the journal learns to each enabled storage that wants them (`onSource`). */
export function subscribeStorages(providers: EventLogProviderService): void {
  for (const storage of providers.storages) {
    const provider = storage.provider
    if (typeof provider.onSource !== "function" || !provider.enabled().ok) continue
    providers.onSource((info) => provider.onSource!(info))
  }
}

/**
 * Registers each storage of the plugin's `providers` into the module container under `lgs_<id>`,
 * as the analytics and integration modules load theirs. Then builds the process's
 * `EventLogProviderService` with one queue per storage and publishes it, so `getEventLogger`
 * finds it from any module's container.
 */
export default async ({ container, options, logger }: LoaderOptions<EventLogModuleOptions>): Promise<void> => {
  const entries = options?.providers ?? []
  const registrations: EventLogProviderRegistration[] = []

  // `moduleProviderLoader` hands `registerServiceFn` only `{ id, options }`; `is_default` is read
  // from the entry itself.
  const isDefault = (id: string) => !!entries.find((entry) => (entry.id ?? "") === id)?.is_default

  await moduleProviderLoader({
    container,
    providers: entries,
    registerServiceFn: async (klass: any, moduleContainer: any, details: { id?: string; options?: unknown }) => {
      const id = details.id ?? klass.identifier
      if (registrations.some((r) => r.id === id)) {
        throw new Error(`@gorgo/medusa-event-log: two storages have the id "${id}"; give each its own \`id\``)
      }
      const key = `${EventLogProviderRegistrationPrefix}${id}`
      moduleContainer.register({
        [key]: asFunction((cradle: any) => new klass(cradle, details.options), {
          lifetime: klass.LIFE_TIME || Lifetime.SINGLETON,
        }),
      })
      moduleContainer.registerAdd(EventLogProviderRegistrationKey, asValue(key))
      registrations.push({ key, id, identifier: klass.identifier, isDefault: isDefault(id) })
    },
  })

  const providers = new EventLogProviderService(
    registrations.map((registration) => ({ ...registration, provider: container.resolve(registration.key) })),
    logger,
    {},
    checkLevels(options)
  )
  checkDefaults(
    providers.storages.map((s) => ({ ...s, readable: typeof s.provider.query === "function" }))
  )

  subscribeStorages(providers)

  container.register({ [EVENT_LOG_PROVIDER_SERVICE_KEY]: asValue(providers) })
  providers.publish()

  if (typeof process?.once === "function") process.once("beforeExit", () => void providers.flush())

  trackStarted(entries, registrations)
}
