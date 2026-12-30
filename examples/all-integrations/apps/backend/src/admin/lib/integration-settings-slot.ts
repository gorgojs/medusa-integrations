import type { ComponentType } from "react"

type IntegrationSettingsSlot = {
  version: 1
  Component: ComponentType<{ providerId: string; sectionIds?: string[] }>
}

/** The settings component of `@gorgo/medusa-integration`, or `undefined` without it or with an older version. */
export function readIntegrationSettingsSlot(): IntegrationSettingsSlot | undefined {
  const slot = (globalThis as { __gorgoAdmin?: { slots?: Record<string, unknown> } }).__gorgoAdmin?.slots?.[
    "integration.settings"
  ] as Partial<IntegrationSettingsSlot> | undefined
  return slot?.version === 1 && slot.Component ? (slot as IntegrationSettingsSlot) : undefined
}
