import { ArrowUpRightMini, ExclamationCircle, InboxSolid, Plug } from "@medusajs/icons"
import { Button, Container, Heading, Text, Tooltip, clx } from "@medusajs/ui"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useHref, useNavigate } from "react-router-dom"
import { useLogStorages, useLogTime, useSourceNames, uniqueEvents } from "../../lib/event-log"
import { useEventPresenter, useTranslate, type Translate } from "../../lib/log-schema"
import type { IntegrationEventLogSlotProps } from "../../lib/integration-slot"
import {
  COUNTED_LEVELS,
  countPeriod,
  useSourceCounts,
  useSourceEvents,
  useSourceNotices,
  useSourceStream,
  type CountPeriod,
  type LevelCounts,
  type SourceScope,
} from "../../lib/source-events"
import type { LogEvent, LogNotice, LogStorageState } from "../../../types"
import { LevelText } from "../event-log/level-text"
import { LogEventDrawer, type EventFilterKind } from "../event-log/log-event-drawer"
import { NoticeBanner } from "../event-log/notice-banner"
import { EmptyState, EventRow, Loading } from "../event-log/widget-parts"
import { SetupStorageDrawer } from "./setup-storage-drawer"

/** Events the section shows at first and adds with each "Show more". */
const PAGE = 5
const PAGE_PATH = "/settings/event-log"

/** Storage providers by the name a merchant knows them by. */
const STORAGE_NAMES: Record<string, string> = {
  "event-log-victorialogs": "VictoriaLogs",
  "event-log-gorgo": "Gorgo Logs",
  "event-log-local": "Memory",
}

/** Settings → Event Log narrowed to this source and instance, plus `extra`. */
function pageLink(scope: SourceScope, extra: Record<string, string> = {}) {
  return `${PAGE_PATH}?${new URLSearchParams({ source: scope.source, instance: scope.instance, ...extra })}`
}


/**
 * A level and its count over the period, the way the table writes levels: the level's coloured name,
 * then the number. A link to those events in Event Log.
 */
const LevelCount = ({ level, count, to }: { level: string; count: number; to: string }) => {
  const { t } = useTranslation()
  return (
    <Tooltip content={t("eventLog.widget.countHint", { level: t(`eventLog.levels.${level}`) })}>
      <Link
        to={to}
        className={clx(
          "flex items-center gap-x-1 rounded-sm outline-none focus-visible:shadow-borders-focus",
          "[&:hover_span:last-child]:underline",
          count === 0 && "opacity-50"
        )}
      >
        <LevelText level={level} />
        <span className="txt-compact-small-plus text-ui-fg-base tabular-nums">{count}</span>
      </Link>
    </Tooltip>
  )
}

/**
 * The counts of each level over the shortest period that holds the newest event: the last 24 hours
 * while the integration writes every day, 7 or 30 days when it writes rarely. The period is named,
 * and its tooltip says why it is this one, so the merchant reads which period the numbers cover.
 * When the newest event is older than 30 days, the strip says so instead of counting nothing.
 */
const PeriodStrip = ({ counts, period, scope }: { counts?: LevelCounts; period?: CountPeriod; scope: SourceScope }) => {
  const { t } = useTranslation()
  if (!period) {
    return (
      <div className="bg-ui-bg-subtle px-6 py-3">
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          {t("eventLog.widget.periods.none")}
        </Text>
      </div>
    )
  }
  if (!counts) return null
  return (
    <div className="bg-ui-bg-subtle flex flex-wrap items-center gap-x-4 gap-y-1 px-6 py-3">
      <Tooltip content={t(`eventLog.widget.periodHints.${period}`)}>
        <Text size="small" leading="compact" className="text-ui-fg-subtle cursor-default">
          {t(`eventLog.widget.periods.${period}`)}
        </Text>
      </Tooltip>
      {COUNTED_LEVELS.map((level) => (
        <LevelCount key={level} level={level} count={counts[level]} to={pageLink(scope, { level, period })} />
      ))}
    </div>
  )
}

/** The storage the journal is read from, named for the empty state: "VictoriaLogs at localhost:9428". */
function storageLabel(storage: LogStorageState | undefined, t: (key: string, options?: Record<string, unknown>) => string) {
  if (!storage) return t("eventLog.widget.storageDown.unknownStorage")
  const name = STORAGE_NAMES[storage.provider] ?? storage.id
  // "localhost:9428", as a merchant reads an address: without the scheme.
  const address = storage.address?.replace(/^[a-z]+:\/\//i, "").replace(/\/$/, "")
  return address ? t("eventLog.widget.storageDown.storageAt", { name, address }) : name
}

function noticeDescription(t: Translate, notice: LogNotice): string | undefined {
  const key = `eventLog.notices.${notice.code}.description`
  const text = t(key, { ...notice.values, sources: notice.sources?.join(", ") ?? "", defaultValue: "" })
  return text && text !== key ? text : undefined
}

/**
 * The integration's journal on its page: the counts of each level over the last 24 hours (or the last
 * 7 or 30 days when it writes rarely), its latest events a page at a time with "Show more" under the
 * list, "View all" to the whole journal of the integration, and the card of an event right there. New events come over the stream.
 * When there is nothing to show, it names why and what to do: the integration has not written yet,
 * the storage does not answer, or the module has no storage.
 *
 * Drawn by the integration module through the `integration.eventLog` slot.
 */
export const IntegrationEventLogWidget = ({ identifier, instanceId, name, docsUrl }: IntegrationEventLogSlotProps) => {
  const { i18n } = useTranslation()
  const t = useTranslate()
  const navigate = useNavigate()
  const scope = useMemo(() => ({ source: `integration:${identifier}`, instance: instanceId ?? "" }), [identifier, instanceId])
  const stream = useSourceStream(scope)
  const query = useSourceEvents(scope, PAGE, stream.live)
  const first = query.data?.pages[0]
  const state = first?.state
  const events = useMemo(() => uniqueEvents(query.data?.pages.flatMap((page) => page.events) ?? []), [query.data])
  const period = state === "ok" ? countPeriod(events[0]?.time) : undefined
  const counts = useSourceCounts(scope, period, events[0]?.id)
  const notices = useSourceNotices(scope.source)
  const storages = useLogStorages()
  const present = useEventPresenter()
  const sources = useSourceNames()
  const time = useLogTime()
  const [openId, setOpenId] = useState<string>()
  const [setupOpen, setSetupOpen] = useState(false)
  const pageHref = useHref(PAGE_PATH)

  const number = (value: number) => new Intl.NumberFormat(i18n.language).format(value)
  const total = first?.count ?? null
  const openIndex = events.findIndex((event) => event.id === openId)

  const onFilter = (kind: EventFilterKind, value: string, event: LogEvent) => {
    const params = new URLSearchParams()
    if (kind === "run") params.set("run_id", value)
    else {
      if (event.source) params.set("source", event.source)
      if (kind === "instance") params.set("instance", value)
      if (kind === "event") params.set("event", value)
    }
    navigate(`${PAGE_PATH}?${params}`)
  }

  const onShowAround = (event: LogEvent) => {
    const at = new Date(event.time).getTime()
    const params = new URLSearchParams({ start: new Date(at - 60_000).toISOString(), end: new Date(at + 60_000).toISOString() })
    if (event.source) params.set("source", event.source)
    navigate(`${PAGE_PATH}?${params}`)
  }

  const hasEvents = state === "ok" && events.length > 0
  const canShowMore = query.hasNextPage && (total === null || events.length < total)

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-x-4 px-6 py-4">
        <div className="flex items-center gap-x-2">
          <Heading level="h2">{t("eventLog.widget.title")}</Heading>
          {stream.live && hasEvents && (
            <Tooltip content={t("eventLog.widget.live")}>
              <span className="bg-ui-tag-green-icon size-1.5 rounded-full" aria-label={t("eventLog.widget.live")} />
            </Tooltip>
          )}
        </div>
      </div>

      {!!notices.length && (
        <div className="flex flex-col gap-y-3 px-6 py-4">
          {notices.map((notice) => (
            <NoticeBanner
              key={notice.code}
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
      )}

      {query.isLoading && <Loading rows={PAGE} strip />}

      {hasEvents && (
        <>
          <PeriodStrip counts={counts} period={period} scope={scope} />
          <div className="flex flex-col gap-y-1 px-4 py-3">
            <Text size="xsmall" leading="compact" className="text-ui-fg-subtle px-2 pb-1">
              {t("eventLog.widget.latest")}
            </Text>
            <ul className="flex flex-col">
              {events.map((event) => {
                const fresh = stream.fresh.includes(event.id)
                return (
                  <EventRow
                    key={event.id}
                    label={present.label(event)}
                    time={fresh ? t("eventLog.widget.justNow") : time(event.time)}
                    level={event.level}
                    message={present.message(event)}
                    fresh={fresh}
                    onOpen={() => setOpenId(event.id)}
                  />
                )
              })}
            </ul>
            {canShowMore && (
              // As Medusa's order activity writes "Show 3 more activities": muted text, not a button.
              <button
                type="button"
                className="self-start rounded-sm px-2 pt-1 text-left outline-none focus-visible:shadow-borders-focus disabled:cursor-wait"
                disabled={query.isFetchingNextPage}
                onClick={() => query.fetchNextPage()}
              >
                <Text size="small" leading="compact" weight="plus" className="text-ui-fg-muted">
                  {t("eventLog.widget.showMore", { count: PAGE })}
                </Text>
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-x-4 px-6 py-3">
            <Text size="small" leading="compact" className="text-ui-fg-subtle tabular-nums">
              {total !== null && events.length >= total
                ? t("eventLog.widget.all", { count: total, formatted: number(total) })
                : total !== null
                  ? t("eventLog.widget.shown", { count: total, shown: number(events.length), formatted: number(total) })
                  : t("eventLog.widget.shownUncounted", { count: events.length, formatted: number(events.length) })}
            </Text>
            <Button size="small" variant="secondary" className="shrink-0" asChild>
              <Link to={pageLink(scope)}>{t("eventLog.widget.viewAll")}</Link>
            </Button>
          </div>
        </>
      )}

      {state === "ok" && !events.length && (
        <EmptyState icon={<InboxSolid />} title={t("eventLog.widget.noEvents.title")} description={t("eventLog.widget.noEvents.description", { name })}>
          {docsUrl && (
            <a
              href={docsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="txt-compact-small-plus text-ui-fg-subtle hover:text-ui-fg-base flex items-center gap-x-0.5"
            >
              {t("eventLog.widget.noEvents.docs")}
              <ArrowUpRightMini />
            </a>
          )}
        </EmptyState>
      )}

      {(state === "rejected" || state === "unreachable") && (
        <EmptyState
          icon={<ExclamationCircle className="text-ui-fg-error" />}
          title={t("eventLog.widget.storageDown.title")}
          description={t(`eventLog.widget.storageDown.${state}`, {
            name,
            storage: storageLabel(
              storages.data?.storages.find((s) => s.id === first?.storage) ?? storages.data?.storages.find((s) => s.is_default),
              t
            ),
          })}
        >
          <Button size="small" variant="secondary" isLoading={query.isRefetching} onClick={() => query.refetch()}>
            {t("eventLog.widget.storageDown.retry")}
          </Button>
          <Link to={`${PAGE_PATH}?storages=1`} className="txt-compact-small-plus text-ui-fg-interactive hover:text-ui-fg-interactive-hover">
            {t("eventLog.widget.storageDown.storages")}
          </Link>
        </EmptyState>
      )}

      {state === "not_configured" && (
        <EmptyState icon={<Plug />} title={t("eventLog.widget.noStorage.title")} description={t("eventLog.widget.noStorage.description", { name })}>
          <Button size="small" variant="secondary" onClick={() => setSetupOpen(true)}>
            {t("eventLog.widget.noStorage.setup")}
          </Button>
        </EmptyState>
      )}

      <SetupStorageDrawer open={setupOpen} onOpenChange={setSetupOpen} name={name} />
      <LogEventDrawer
        id={openId}
        fromTable={openIndex >= 0 ? events[openIndex] : undefined}
        storage={undefined}
        sourceName={sources.name}
        onClose={() => setOpenId(undefined)}
        onFilter={onFilter}
        onShowAround={onShowAround}
        onPrevious={openIndex > 0 ? () => setOpenId(events[openIndex - 1].id) : undefined}
        onNext={openIndex >= 0 && openIndex < events.length - 1 ? () => setOpenId(events[openIndex + 1].id) : undefined}
        linkHref={(event) => new URL(`${pageHref}?event_id=${event.id}`, window.location.origin).toString()}
      />
    </Container>
  )
}
