import { readFileSync } from "node:fs"
import path from "node:path"
import { createTelemetryClient } from "@gorgo/telemetry"
import type { EventLogProviderEntry, EventLogProviderRegistration } from "../types"

type PackageInfo = { name: string; version: string }

/** The nearest package.json above `startDir` that has a name and a version. */
function nearestPackage(startDir: string): PackageInfo | undefined {
  let dir = path.resolve(startDir)
  while (true) {
    try {
      const { name, version } = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf-8"))
      if (name && version) return { name, version }
    } catch {
      // keep walking up
    }
    const parent = path.dirname(dir)
    if (parent === dir) return undefined
    dir = parent
  }
}

/**
 * The npm package that ships each storage, by the storage's identifier. A storage from the
 * project's own files is left out: the nearest package.json there is the project's, and its name
 * must not be sent.
 */
function storagePackages(entries: EventLogProviderEntry[]): Map<string, PackageInfo> {
  const out = new Map<string, PackageInfo>()
  for (const { resolve: spec } of entries) {
    if (typeof spec !== "string" || spec.startsWith(".") || path.isAbsolute(spec)) continue
    try {
      // From the project first, the way Medusa loads providers: under pnpm or Yarn PnP this
      // package cannot see another plugin.
      let file: string
      try {
        file = require.resolve(spec, { paths: [process.cwd()] })
      } catch {
        file = require.resolve(spec)
      }
      const info = nearestPackage(path.dirname(file))
      if (!info || !(spec === info.name || spec.startsWith(`${info.name}/`))) continue
      const loaded = require(file)
      for (const service of (loaded?.default ?? loaded)?.services ?? []) {
        if (service?.identifier) out.set(service.identifier, info)
      }
    } catch {
      // one storage that cannot be resolved must not hide the others
    }
  }
  return out
}

/**
 * Sends `plugin.started` with the registered storages, in the shape `@gorgo/medusa-integration`
 * sends its providers, so one dashboard reads both. Neither the `id` from `medusa-config.ts` nor
 * the options are sent. Never throws.
 */
export function trackStarted(
  entries: EventLogProviderEntry[],
  registrations: Pick<EventLogProviderRegistration, "identifier">[]
): void {
  try {
    const packages = storagePackages(entries)
    const providers = registrations.map(({ identifier }) => ({
      category: "event-log",
      id: identifier,
      package_name: packages.get(identifier)?.name ?? null,
      package_version: packages.get(identifier)?.version ?? null,
    }))
    createTelemetryClient({ packageDir: __dirname }).track("plugin.started", {
      providers,
      provider_count: providers.length,
    })
  } catch {
    // telemetry must never break the start
  }
}
