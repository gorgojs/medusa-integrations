import { useQuery } from "@tanstack/react-query"
import { useCallback, useMemo, type ComponentType } from "react"
import { useTranslation } from "react-i18next"
import { sdk } from "./sdk"

/**
 * The journal's section on an integration's page is drawn by `@gorgo/medusa-event-log`, which
 * registers it in `globalThis.__gorgoAdmin.slots`. Nothing is imported from that plugin: a bundled
 * import of a package the merchant did not install would break the whole Admin build. This file
 * repeats the slot's contract and tells "not installed" from "installed".
 */
export type EventLogSlotProps = {
  identifier: string
  /** `null` for the default instance. */
  instanceId: string | null
  name: string
  docsUrl?: string
}

type EventLogSlot = { version: 1; Component: ComponentType<EventLogSlotProps> }

/** The section of the installed plugin, when it speaks a version of the contract this module knows. */
export function readEventLogSlot(): EventLogSlot | undefined {
  const slot = (globalThis as { __gorgoAdmin?: { slots?: Record<string, unknown> } }).__gorgoAdmin?.slots?.["integration.eventLog"] as
    | Partial<EventLogSlot>
    | undefined
  return slot?.version === 1 && slot.Component ? (slot as EventLogSlot) : undefined
}

/** Whether `@gorgo/medusa-event-log` is installed: its list route answers. `undefined` while asking. */
export function useEventLogInstalled(enabled: boolean): boolean | undefined {
  const { data } = useQuery({
    queryKey: ["integration-journal", "installed"],
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      try {
        await sdk.client.fetch("/admin/event-log", { query: { limit: 1 } })
        return true
      } catch (error) {
        // A `FetchError` from the SDK; checked by shape, the SDK may be a second copy.
        return (error as { status?: number })?.status !== 404
      }
    },
  })
  return data
}

/** "Nov 16, 16:30:53": the moment of an event, to the second. */
export function useJournalTimestamp(): (iso: string) => string {
  const { i18n } = useTranslation()
  const format = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }),
    [i18n.language]
  )
  return useCallback(
    (iso: string) => {
      const date = new Date(iso)
      return Number.isNaN(date.getTime()) ? iso : format.format(date)
    },
    [format]
  )
}
