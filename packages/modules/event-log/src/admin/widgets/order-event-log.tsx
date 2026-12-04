import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { ExclamationCircle, InboxSolid } from "@medusajs/icons"
import { Button, Container, Heading, Text } from "@medusajs/ui"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useHref, useNavigate } from "react-router-dom"
import { EmptyState, EventRow, Loading } from "../components/event-log/widget-parts"
import { LogEventDrawer, type EventFilterKind } from "../components/event-log/log-event-drawer"
import { uniqueEvents, useLogTime, useSourceNames } from "../lib/event-log"
import { useEventPresenter } from "../lib/log-schema"
import { useRelatedEvents } from "../lib/related-events"
import type { LogEvent } from "../../types"

/** Events the section shows at first and adds with each "Show more". */
const PAGE = 5
const PAGE_PATH = "/settings/event-log"

/**
 * The order's story in the journal, next to Medusa's own activity: what Medusa did with the order
 * (the bridge of `events`), what the payment provider heard from its bank, what went to 1C, and what
 * the store's own code wrote about it. The backend ties events to the order through its cart,
 * payment sessions, payments, fulfillments and returns, so each writer keeps the key it knows.
 *
 * Without a storage the section is not drawn: the order's page is not the place to set one up.
 */
const OrderEventLogWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const related = `order:${order.id}`
  const query = useRelatedEvents(related, PAGE)
  const first = query.data?.pages[0]
  const state = first?.state
  const events = useMemo(() => uniqueEvents(query.data?.pages.flatMap((page) => page.events) ?? []), [query.data])
  const present = useEventPresenter()
  const sources = useSourceNames()
  const time = useLogTime()
  const [openId, setOpenId] = useState<string>()
  const pageHref = useHref(PAGE_PATH)

  if (state === "not_configured") return null

  const number = (value: number) => new Intl.NumberFormat(i18n.language).format(value)
  const total = first?.count ?? null
  const openIndex = events.findIndex((event) => event.id === openId)
  const hasEvents = state === "ok" && events.length > 0
  const canShowMore = query.hasNextPage && (total === null || events.length < total)
  const viewAll = `${PAGE_PATH}?${new URLSearchParams({ related })}`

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
    navigate(`${PAGE_PATH}?${params}`)
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-x-4 px-6 py-4">
        <Heading level="h2">{t("eventLog.widget.title")}</Heading>
      </div>

      {query.isLoading && <Loading rows={3} />}

      {hasEvents && (
        <>
          <div className="flex flex-col gap-y-1 px-4 py-3">
            <ul className="flex flex-col">
              {events.map((event) => (
                <EventRow
                  key={event.id}
                  label={present.label(event)}
                  time={time(event.time)}
                  level={event.level}
                  source={sources.name(event.source)}
                  message={present.message(event)}
                  onOpen={() => setOpenId(event.id)}
                />
              ))}
            </ul>
            {canShowMore && (
              <Button
                size="small"
                variant="transparent"
                className="text-ui-fg-subtle mt-1 w-full"
                isLoading={query.isFetchingNextPage}
                onClick={() => query.fetchNextPage()}
              >
                {t("eventLog.widget.showMore", { count: PAGE })}
              </Button>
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
              <Link to={viewAll}>{t("eventLog.widget.viewAll")}</Link>
            </Button>
          </div>
        </>
      )}

      {state === "ok" && !events.length && (
        <EmptyState
          icon={<InboxSolid />}
          title={t("eventLog.orderWidget.empty.title")}
          description={t("eventLog.orderWidget.empty.description")}
        />
      )}

      {(state === "rejected" || state === "unreachable") && (
        <EmptyState
          icon={<ExclamationCircle className="text-ui-fg-error" />}
          title={t("eventLog.widget.storageDown.title")}
          description={t("eventLog.orderWidget.storageDown")}
        >
          <Button size="small" variant="secondary" isLoading={query.isRefetching} onClick={() => query.refetch()}>
            {t("eventLog.widget.storageDown.retry")}
          </Button>
          <Link to={`${PAGE_PATH}?storages=1`} className="txt-compact-small-plus text-ui-fg-interactive hover:text-ui-fg-interactive-hover">
            {t("eventLog.widget.storageDown.storages")}
          </Link>
        </EmptyState>
      )}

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

export const config = defineWidgetConfig({
  zone: "order.details.after",
})

export default OrderEventLogWidget
