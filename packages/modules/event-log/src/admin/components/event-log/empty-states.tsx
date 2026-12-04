import { ExclamationCircle, InboxSolid, MagnifyingGlass, Plug } from "@medusajs/icons"
import { Alert, Button, CodeBlock, Text } from "@medusajs/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { EXAMPLE_CONFIG } from "./storages"
import { STORAGES_DOCS_URL } from "./storages-drawer"

const Link = ({ href, children }: { href: string; children: ReactNode }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer noopener"
    className="txt-compact-small-plus text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
  >
    {children}
  </a>
)

/** One state in place of the table: an icon, what happened, why, and what to do about it. */
const EmptyState = ({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode
  title: string
  description: ReactNode
  children?: ReactNode
}) => (
  <div className="flex flex-col items-center gap-y-2 px-6 py-12 text-center">
    <div className="bg-ui-bg-component text-ui-fg-subtle mb-1 flex size-10 items-center justify-center rounded-lg">{icon}</div>
    <Text size="small" leading="compact" weight="plus">
      {title}
    </Text>
    <Text size="small" className="text-ui-fg-subtle max-w-md">
      {description}
    </Text>
    {children && <div className="mt-2 flex flex-wrap items-center justify-center gap-2">{children}</div>}
  </div>
)

/** The filters or the period leave nothing: what was looked for, when it last happened, and the way out. */
export const NoMatches = ({
  lastSeen,
  wider,
  onWiden,
  onClear,
}: {
  /** "3 hours ago", when an event of these filters exists outside the period. */
  lastSeen?: string
  /** The label of the wider period, e.g. "Last 7 days". */
  wider?: string
  onWiden?: () => void
  onClear?: () => void
}) => {
  const { t } = useTranslation()
  return (
    <EmptyState
      icon={<MagnifyingGlass />}
      title={t("eventLog.empty.noMatches.title")}
      description={
        lastSeen ? t("eventLog.empty.noMatches.lastSeen", { time: lastSeen }) : t("eventLog.empty.noMatches.description")
      }
    >
      {wider && onWiden && (
        <Button size="small" variant="secondary" onClick={onWiden}>
          {t("eventLog.empty.noMatches.widen", { period: wider })}
        </Button>
      )}
      {onClear && (
        <Button size="small" variant="secondary" onClick={onClear}>
          {t("eventLog.empty.noMatches.clear")}
        </Button>
      )}
    </EmptyState>
  )
}

/** Nothing was ever written to the storage. */
export const NoEventsYet = ({ onTest, testing }: { onTest?: () => void; testing?: boolean }) => {
  const { t } = useTranslation()
  return (
    <EmptyState icon={<InboxSolid />} title={t("eventLog.empty.noEvents.title")} description={t("eventLog.empty.noEvents.description")}>
      {onTest && (
        <Button size="small" variant="secondary" isLoading={testing} onClick={onTest}>
          {t("eventLog.empty.noEvents.test")}
        </Button>
      )}
      <Link href={STORAGES_DOCS_URL}>{t("eventLog.empty.noEvents.docs")}</Link>
    </EmptyState>
  )
}

/** The storage the table reads did not answer, or refused. */
export const StorageUnavailable = ({
  state,
  storage,
  detail,
  fallback,
  onRetry,
  onFallback,
  onStorages,
}: {
  state: "rejected" | "unreachable"
  storage: string | null
  detail?: string
  /** Another readable storage to read meanwhile. */
  fallback?: string
  onRetry: () => void
  onFallback?: () => void
  onStorages: () => void
}) => {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col">
      <div className="px-6 pt-4">
        <Alert variant="error">{t(`eventLog.empty.unavailable.${state}`, { storage: storage ?? "" })}</Alert>
      </div>
      <EmptyState
        icon={<ExclamationCircle className="text-ui-tag-red-icon" />}
        title={t("eventLog.empty.unavailable.title")}
        description={
          <>
            {detail && <span className="font-mono">{detail}. </span>}
            {fallback ? t("eventLog.empty.unavailable.withFallback", { fallback }) : t("eventLog.empty.unavailable.description")}
          </>
        }
      >
        <Button size="small" variant="secondary" onClick={onRetry}>
          {t("eventLog.empty.unavailable.retry")}
        </Button>
        {fallback && onFallback && (
          <Button size="small" variant="secondary" onClick={onFallback}>
            {t("eventLog.empty.unavailable.readFallback", { fallback })}
          </Button>
        )}
        <Button size="small" variant="transparent" className="text-ui-fg-interactive" onClick={onStorages}>
          {t("eventLog.storages.button")}
        </Button>
      </EmptyState>
    </div>
  )
}

/** The module is on but has no storage, or none Admin can read. */
export const NotConfigured = ({ unstored, readerMissing }: { unstored: number; readerMissing?: boolean }) => {
  const { t } = useTranslation()
  return (
    <EmptyState
      icon={<Plug />}
      title={readerMissing ? t("eventLog.empty.noReader.title") : t("eventLog.empty.notConfigured.title")}
      description={readerMissing ? t("eventLog.banners.noReader") : t("eventLog.banners.notConfigured.description", { count: unstored })}
    >
      {/* One column: the example, then the link under it. Wide enough for the longest line of the
          example (750px, and CodeBlock gives the code 90%); inline, since Admin's Tailwind does not
          see arbitrary classes of a plugin. */}
      <div className="flex max-w-full flex-col items-center gap-y-3" style={{ width: 880 }}>
        {!readerMissing && (
          <div className="w-full text-left">
            <CodeBlock snippets={[{ label: "medusa-config.ts", language: "tsx", code: EXAMPLE_CONFIG, hideLineNumbers: true }]}>
              <CodeBlock.Body />
            </CodeBlock>
          </div>
        )}
        <Link href={STORAGES_DOCS_URL}>{t("eventLog.empty.notConfigured.docs")}</Link>
      </div>
    </EmptyState>
  )
}
