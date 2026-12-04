import { createHash } from "node:crypto"
import type { EventCatalog } from "./event-catalog"
import type { EventTranslations } from "@gorgo/event-logger"

/** JSON with the keys of every object sorted, so equal content gives equal text in any order. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null"
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`
}

/**
 * The hash of what a source's readers need to show its events: the catalog and its translations.
 * The label and the package are not in it: the hash names the content, which Gorgo's cloud keeps
 * once for every project with the same version of a package. Hex sha256.
 */
export function sourceHash(content: { catalog: EventCatalog; translations?: EventTranslations }): string {
  return createHash("sha256")
    .update(canonicalJson({ catalog: content.catalog ?? {}, translations: content.translations ?? {} }))
    .digest("hex")
}
