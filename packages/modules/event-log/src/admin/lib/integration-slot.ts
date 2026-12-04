import type { ComponentType } from "react"

/**
 * The journal's section on an integration's page. The integration module draws the page and has no
 * import of this plugin, which a merchant may not install: it finds the section in a registry on
 * `globalThis` instead. Admin loads every plugin's entry before it renders, so the section is there
 * by the time the page asks.
 *
 * The contract is versioned. The integration module draws the section only for a version it knows,
 * and a link to Settings → Event Log otherwise. Bump `version` when the props change incompatibly.
 */
export type IntegrationEventLogSlotProps = {
  identifier: string
  /** `null` for the default instance. */
  instanceId: string | null
  /** The integration's display name, as its page shows it. */
  name: string
  docsUrl?: string
}

export type IntegrationEventLogSlot = { version: 1; Component: ComponentType<IntegrationEventLogSlotProps> }

export const INTEGRATION_EVENT_LOG_SLOT = "integration.eventLog"

type GorgoAdmin = { slots: Record<string, unknown> }

export function registerIntegrationEventLogSlot(Component: IntegrationEventLogSlot["Component"]) {
  const root = globalThis as { __gorgoAdmin?: GorgoAdmin }
  root.__gorgoAdmin ??= { slots: {} }
  root.__gorgoAdmin.slots ??= {}
  root.__gorgoAdmin.slots[INTEGRATION_EVENT_LOG_SLOT] = { version: 1, Component } satisfies IntegrationEventLogSlot
}
