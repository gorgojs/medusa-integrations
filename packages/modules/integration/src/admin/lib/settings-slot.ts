import type { ComponentType } from "react"

/**
 * The settings of an integration, for pages and widgets of other plugins. They read the component
 * from `globalThis.__gorgoAdmin.slots` and import nothing from this module, which may not be
 * installed. Bump `version` when the props change incompatibly.
 */
export type IntegrationSettingsSlotProps = {
  /** The instance's key, `int_<identifier>[_<instanceId>]`. */
  providerId: string
  /** Descriptor section ids to show. All of them when omitted. */
  sectionIds?: string[]
}

export type IntegrationSettingsSlot = { version: 1; Component: ComponentType<IntegrationSettingsSlotProps> }

export const INTEGRATION_SETTINGS_SLOT = "integration.settings"

type GorgoAdmin = { slots: Record<string, unknown> }

export function registerIntegrationSettingsSlot(Component: IntegrationSettingsSlot["Component"]) {
  const root = globalThis as { __gorgoAdmin?: GorgoAdmin }
  root.__gorgoAdmin ??= { slots: {} }
  root.__gorgoAdmin.slots ??= {}
  root.__gorgoAdmin.slots[INTEGRATION_SETTINGS_SLOT] = { version: 1, Component } satisfies IntegrationSettingsSlot
}
