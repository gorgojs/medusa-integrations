import { asValue } from "@medusajs/framework/awilix"
import { moduleProviderLoader } from "@medusajs/framework/modules-sdk"
import {
  LoaderOptions,
  Logger,
  ModuleProvider,
  ModulesSdkTypes,
} from "@medusajs/framework/types"
import { createTelemetryClient, getMachineId } from "@gorgo/telemetry"
import { registerEventSource } from "@gorgo/event-logger"
import {
  INTEGRATION_OPTIONS_KEY,
  INTEGRATION_PACKAGE_META_KEY,
  IntegrationProviderRegistrationPrefix,
  type PackageMetaMap,
} from "../types"
import IntegrationProviderService from "../services/integration-provider"
import { findUnmarkedSecretCandidates } from "../descriptor/introspect"
import { resolvePackageMetaByIdentifier } from "./resolve-package-meta"
import { warnDuplicateIdentifiers } from "./duplicate-identifiers"
import { registerIntegrationProvider } from "./register-provider"

type ProviderTelemetry = {
  category: string
  id: string
  package_name: string | null
  package_version: string | null
}

const trackStarted = async (container: any, packageMeta: PackageMetaMap): Promise<void> => {
  try {
    const telemetry = createTelemetryClient({ packageDir: __dirname })

    const providerService = new IntegrationProviderService(container.cradle)
    const list: ProviderTelemetry[] = providerService.listRegistrations().map((r) => {
      const meta = packageMeta[r.identifier]
      return {
        category: r.provider.descriptor.category,
        id: r.identifier,
        package_name: meta?.name ?? null,
        package_version: meta?.version ?? null,
      }
    })

    telemetry.track("plugin.started", { providers: list, provider_count: list.length })
  } catch {
    // never throw from telemetry
  }
}

/**
 * Warn once per provider about options named like a credential but not declared `secret: true`:
 * their values are shown in the admin and kept in the change history in clear text.
 */
const warnUnmarkedSecrets = (container: any, logger?: Logger): void => {
  try {
    const log = logger ?? container.resolve("logger")
    const seen = new Set<string>()
    for (const r of new IntegrationProviderService(container.cradle).listRegistrations()) {
      if (seen.has(r.identifier)) continue
      seen.add(r.identifier)
      for (const option of findUnmarkedSecretCandidates(r.provider.descriptor)) {
        log.warn(
          `[integration] Provider "${r.identifier}" declares option "${option}" without secret: true. ` +
            `Its value is shown in the admin and kept in the change history in clear text. ` +
            `Declare it secret: true if it is a credential.`
        )
      }
    }
  } catch {
    // a hint for provider authors must never break loading
  }
}

/**
 * Declares each provider's event catalog and translations to the journal at start, so a source
 * nobody has written to yet is known too: 1C writes on its first exchange, a payment on its first
 * payment. One source per provider, however many instances it has. A provider that fails to build
 * is skipped; the others are still declared.
 */
export const registerEventSources = (container: any, packageMeta: PackageMetaMap): void => {
  const keys = Object.keys(container.registrations ?? {}).filter((k) => k.startsWith(IntegrationProviderRegistrationPrefix))
  const done = new Set<string>()
  for (const key of keys) {
    try {
      const provider = container.resolve(key)
      const identifier: string = provider.getIdentifier()
      const { events, translations } = provider.descriptor ?? {}
      if (done.has(identifier) || !(events || translations)) continue
      done.add(identifier)
      const meta = packageMeta[identifier]
      registerEventSource({
        integration: identifier,
        events,
        translations,
        ...(meta?.name && meta?.version ? { package: { name: meta.name, version: meta.version } } : {}),
      })
    } catch {
      // A provider that cannot be built says so where it is used; the journal does without it.
    }
  }
}

/**
 * Registers each integration-provider class from the integration plugin's `options.providers`,
 * each entry being `{ resolve, id?, options? }`, under `int_<identifier>_<instanceId>` (see
 * `registerIntegrationProvider`). Also exposes the resolved module options (encryptionKey, …)
 * under INTEGRATION_OPTIONS_KEY for the module service.
 */
export default async ({
  container,
  options,
  logger,
}: LoaderOptions<
  (
    | ModulesSdkTypes.ModuleServiceInitializeOptions
    | ModulesSdkTypes.ModuleServiceInitializeCustomDataLayerOptions
  ) & { providers?: ModuleProvider[] }
>): Promise<void> => {
  const packageMeta = resolvePackageMetaByIdentifier(options?.providers ?? [])
  warnDuplicateIdentifiers(options?.providers ?? [], () => logger ?? container.resolve("logger"))

  container.register({
    [INTEGRATION_OPTIONS_KEY]: asValue(options ?? {}),
    [INTEGRATION_PACKAGE_META_KEY]: asValue(packageMeta),
  })

  await moduleProviderLoader({
    container,
    providers: options?.providers || [],
    registerServiceFn: async (klass, container, details) => registerIntegrationProvider(klass, container, details),
  })

  // Before telemetry, which may fail: the catalogs do not depend on it.
  registerEventSources(container, packageMeta)

  warnUnmarkedSecrets(container, logger)

  // Providers are now registered — announce them (guarded; never throws).
  await trackStarted(container, packageMeta)
}
