import { Alert, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { NoticeBanner } from "./notice-banner"
import { useLogStorages } from "../../lib/event-log"
import type { LogNotice } from "../../../types"

export const EXAMPLE_CONFIG = `plugins: [
  {
    resolve: "@gorgo/medusa-event-log",
    options: {
      providers: [
        {
          resolve: "@gorgo/medusa-event-log/providers/event-log-victorialogs",
          id: "vl",
          options: { url: process.env.VICTORIALOGS_URL },
        },
      ],
    },
  },
]`

/** The translated description, or nothing for a code this Admin has no text for: the title already carries the message. */
function noticeDescription(t: ReturnType<typeof useTranslation>["t"], notice: LogNotice): string | undefined {
  const key = `eventLog.notices.${notice.code}.description`
  const values = { ...notice.values, sources: notice.sources?.join(", ") ?? "" }
  const text = t(key, { ...values, defaultValue: "" })
  return text && text !== key ? text : undefined
}

/**
 * What needs the merchant's attention while the journal works, at the top of the page: a storage in
 * this process's memory in production, and what a storage reports about itself. No storage, no
 * reader and a storage that does not answer replace the table instead (`empty-states.tsx`).
 */
export const EventLogBanners = () => {
  const { t } = useTranslation()
  const { data } = useLogStorages()
  if (!data) return null

  const inMemory = data.storages.find((s) => s.provider === "event-log-local" && s.detail)
  const notices = data.storages.flatMap((s) => s.notices ?? [])
  if (!inMemory && !notices.length) return null

  return (
    <div className="flex flex-col gap-y-2 px-6 py-4">
      {inMemory && (
        <Alert variant="warning">
          <Text size="small" weight="plus">
            {t("eventLog.banners.inMemory.title")}
          </Text>
          <Text size="small" className="text-ui-fg-subtle">
            {t("eventLog.banners.inMemory.description")}
          </Text>
        </Alert>
      )}
      {notices.map((notice) => (
        <NoticeBanner
          key={`${notice.code}:${notice.sources?.join(",") ?? ""}`}
          level={notice.level}
          title={t(`eventLog.notices.${notice.code}.title`, { defaultValue: notice.message })}
          description={noticeDescription(t, notice)}
          action={
            notice.action && {
              label: t(`eventLog.notices.actions.${notice.action.code}`, { defaultValue: notice.action.code }),
              href: notice.action.href,
            }
          }
        />
      ))}
    </div>
  )
}
