/**
 * Who wrote an event. One writer keeps one source for good: the integration page finds its events
 * by it, the catalog is registered on it, and a source that changes splits the history in two.
 *
 * - `{ integration: "1c" }` → `integration:1c`, a package with an integration descriptor. Everything
 *   that package writes uses it, subscribers and jobs included, so it all shows on the integration page.
 * - `{ plugin: "@acme/medusa-crm" }` → `plugin:@acme/medusa-crm`, any other plugin, by its package name.
 * - `{ app: true }` → `app`, the store's own code; `{ app: "crm" }` → `app:crm` for one part of it.
 */
export type EventSource = { integration: string } | { plugin: string } | { app: true | string }

const INTEGRATION_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/
const APP_AREA = /^[a-z0-9][a-z0-9_-]*$/
const SOURCE = /^(?:integration:[A-Za-z0-9][A-Za-z0-9._-]*|plugin:(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*|app(?::[a-z0-9][a-z0-9_-]*)?|medusa)$/

/** The source string, or `undefined` when the parts break the format. */
export function formatEventSource(source: EventSource): string | undefined {
  if ("integration" in source) {
    return typeof source.integration === "string" && INTEGRATION_ID.test(source.integration)
      ? `integration:${source.integration}`
      : undefined
  }
  if ("plugin" in source) {
    return typeof source.plugin === "string" && PACKAGE_NAME.test(source.plugin) ? `plugin:${source.plugin}` : undefined
  }
  if ("app" in source) {
    if (source.app === true) return "app"
    return typeof source.app === "string" && APP_AREA.test(source.app) ? `app:${source.app}` : undefined
  }
  return undefined
}

/** Whether a string is a source the journal knows: the three above, or `medusa` for Medusa's own events. */
export function isEventSource(source: string): boolean {
  return SOURCE.test(source)
}
