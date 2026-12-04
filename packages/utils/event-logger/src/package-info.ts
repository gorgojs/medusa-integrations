import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import type { EventPackage } from "./types"

/**
 * The name and version of the package `dir` belongs to: the nearest `package.json` with both, going
 * up from `dir`. Call it once per module with `__dirname`. Never throws.
 */
export function packageInfo(dir: string): EventPackage | undefined {
  try {
    let current = dir
    for (;;) {
      const file = join(current, "package.json")
      if (existsSync(file)) {
        const json = JSON.parse(readFileSync(file, "utf8")) as { name?: unknown; version?: unknown }
        if (typeof json.name === "string" && json.name && typeof json.version === "string" && json.version) {
          return { name: json.name, version: json.version }
        }
      }
      const parent = dirname(current)
      if (parent === current) return undefined
      current = parent
    }
  } catch {
    return undefined
  }
}
