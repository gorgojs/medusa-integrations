import { ChevronDownMini, ChevronUpMini, Link as LinkIcon, SquareTwoStack } from "@medusajs/icons"
import { Badge, Button, CodeBlock, Copy, Drawer, Heading, IconButton, StatusBadge, Tabs, Text, Tooltip, clx, toast } from "@medusajs/ui"
import { useEffect, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useEventContext, useLogDuration, useLogEvent, useLogTime, useRelativeTime } from "../../lib/event-log"
import { useEventPresenter } from "../../lib/log-schema"
import type { LogEvent } from "../../../types"
import { STATUS_COLOR } from "./colors"
import { AttributeValue } from "./attribute-value"
import { LevelText } from "./level-text"

/** A titled band of the card; `actions` sit on its right. */
const Section = ({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) => (
  <section className="border-ui-border-base border-b last:border-b-0">
    <div className="bg-ui-bg-subtle border-ui-border-base flex min-h-10 items-center justify-between gap-x-2 border-b px-6 py-2">
      <Text size="small" leading="compact" weight="plus">
        {title}
      </Text>
      <div className="flex items-center gap-x-1">{actions}</div>
    </div>
    <div className="divide-ui-border-base divide-y">{children}</div>
  </section>
)

const Row = ({ label, mono, children }: { label: string; mono?: boolean; children: ReactNode }) => (
  // Admin builds Tailwind from its own sources, so a plugin's arbitrary values (`grid-cols-[…]`) never exist.
  <div className="grid items-center gap-x-4 px-6 py-2" style={{ gridTemplateColumns: "minmax(0,2fr) minmax(0,3fr)" }}>
    <Text size="small" leading="compact" className="text-ui-fg-subtle" style={{ overflowWrap: "anywhere" }}>
      {label}
    </Text>
    <div className={clx("text-ui-fg-base txt-compact-small min-w-0", mono && "font-mono")} style={{ overflowWrap: "anywhere" }}>
      {children}
    </div>
  </div>
)

/** A value that narrows the table to it: a link, not a button, so it reads as "show all such". */
const FilterLink = ({ title, onClick, children, mono }: { title: string; onClick: () => void; children: ReactNode; mono?: boolean }) => (
  <button
    type="button"
    title={title}
    onClick={onClick}
    className={clx(
      "text-ui-fg-interactive hover:text-ui-fg-interactive-hover txt-compact-small text-left outline-none focus-visible:underline",
      mono && "font-mono"
    )}
  >
    {children}
  </button>
)

/** An id with a copy button beside it, always visible. */
export const CopyableId = ({ value, children }: { value: string; children?: ReactNode }) => (
  <span className="inline-flex max-w-full items-center gap-x-1">
    <span className="min-w-0 font-mono" style={{ overflowWrap: "anywhere" }}>
      {children ?? value}
    </span>
    <Copy content={value} className="text-ui-fg-muted shrink-0" />
  </span>
)

/** The event as it is stored, for a developer to read or copy whole. */
const EventJson = ({ event }: { event: LogEvent }) => {
  const { t } = useTranslation()
  const code = JSON.stringify(event, null, 2)
  return (
    <CodeBlock
      snippets={[
        {
          label: t("eventLog.event.jsonLabel", { count: Object.keys(event).length }),
          language: "json",
          code,
          hideLineNumbers: true,
        },
      ]}
    >
      <CodeBlock.Header />
      <CodeBlock.Body />
    </CodeBlock>
  )
}

export type EventFilterKind = "source" | "event" | "instance" | "run"

/**
 * The card of one event: its message, its own fields, its details, and the events of the same
 * source around it. The source, the event and the instance are links that filter the table by
 * them; ids can be copied. Uses the row the table already holds; a link opened from elsewhere
 * loads the event by id.
 */
export const LogEventDrawer = ({
  id,
  fromTable,
  storage,
  sourceName,
  onClose,
  onFilter,
  onShowAround,
  onPrevious,
  onNext,
  linkHref,
}: {
  id: string | undefined
  fromTable: LogEvent | undefined
  storage: string | undefined
  sourceName: (source: string | null) => string
  onClose: () => void
  /** Filters the table by this value and closes the card. */
  onFilter: (kind: EventFilterKind, value: string, event: LogEvent) => void
  /** Opens the table on the moments around this event. */
  onShowAround: (event: LogEvent) => void
  /** The newer and the older row of the table, when there is one. */
  onPrevious?: () => void
  onNext?: () => void
  /** The link "Copy link" copies; the page's own address without it. */
  linkHref?: (event: LogEvent) => string
}) => {
  const { t, i18n } = useTranslation()
  const duration = useLogDuration()
  const time = useLogTime()
  const ago = useRelativeTime()
  const present = useEventPresenter()
  const loaded = useLogEvent(id, storage, !fromTable)
  const event = fromTable ?? loaded.data?.event
  const context = useEventContext(event, storage)
  const [tab, setTab] = useState<"overview" | "json">("overview")

  // ↑ and ↓ walk the table while the card is open, as in a mail client.
  useEffect(() => {
    if (!id) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return
      if (e.key === "ArrowUp" && onPrevious) {
        e.preventDefault()
        onPrevious()
      } else if (e.key === "ArrowDown" && onNext) {
        e.preventDefault()
        onNext()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [id, onPrevious, onNext])

  const fullTime = (iso: string) => {
    const date = new Date(iso)
    return Number.isNaN(date.getTime())
      ? iso
      : new Intl.DateTimeFormat(i18n.language, {
          dateStyle: "medium",
          timeStyle: "medium",
          hourCycle: "h23",
        }).format(date) + `.${String(date.getMilliseconds()).padStart(3, "0")}`
  }

  const copyLink = () => {
    navigator.clipboard
      .writeText(event && linkHref ? linkHref(event) : window.location.href)
      .then(() => toast.success(t("eventLog.event.linkCopied")))
      .catch(() => undefined)
  }

  const [copied, setCopied] = useState(false)
  const copyJson = () => {
    if (!event) return
    navigator.clipboard
      .writeText(JSON.stringify(event, null, 2))
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      })
      .catch(() => undefined)
  }

  const attributes = event ? present.attributes(event) : []
  const message = event ? present.message(event) : ""
  const filter = (kind: EventFilterKind, value: string) => event && onFilter(kind, value, event)

  return (
    <Drawer open={!!id} onOpenChange={(open) => !open && onClose()}>
      <Drawer.Content onOpenAutoFocus={(e) => e.preventDefault()}>
        <Drawer.Header className="w-full">
          <div className="flex w-full items-center justify-between gap-x-2">
            <Drawer.Title asChild>
              <Heading>{t("eventLog.event.heading")}</Heading>
            </Drawer.Title>
            <div className="flex items-center gap-x-1">
              <Tooltip content={t("eventLog.event.previous")}>
                <IconButton size="small" variant="transparent" disabled={!onPrevious} onClick={onPrevious} aria-label={t("eventLog.event.previous")}>
                  <ChevronUpMini />
                </IconButton>
              </Tooltip>
              <Tooltip content={t("eventLog.event.next")}>
                <IconButton size="small" variant="transparent" disabled={!onNext} onClick={onNext} aria-label={t("eventLog.event.next")}>
                  <ChevronDownMini />
                </IconButton>
              </Tooltip>
              <Tooltip content={t("eventLog.event.copyLink")}>
                <IconButton size="small" variant="transparent" onClick={copyLink} aria-label={t("eventLog.event.copyLink")}>
                  <LinkIcon />
                </IconButton>
              </Tooltip>
            </div>
          </div>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col overflow-y-auto p-0">
          {!event ? (
            <div className="px-6 py-4">
              <Text size="small" className="text-ui-fg-subtle">
                {loaded.isError ? t("eventLog.event.notFound") : t("eventLog.event.loading")}
              </Text>
            </div>
          ) : (
            <Tabs value={tab} onValueChange={(value) => setTab(value as "overview" | "json")} className="flex flex-col">
              <div className="border-ui-border-base shrink-0 border-b px-6 py-3">
                <Tabs.List>
                  <Tabs.Trigger value="overview">{t("eventLog.event.tabs.overview")}</Tabs.Trigger>
                  <Tabs.Trigger value="json">{t("eventLog.event.tabs.json")}</Tabs.Trigger>
                </Tabs.List>
              </div>
              <Tabs.Content value="json" className="px-6 py-4">
                <EventJson event={event} />
              </Tabs.Content>
              <Tabs.Content value="overview">
                <Section
                  title={t("eventLog.event.message")}
                  actions={
                    <Copy content={message} asChild>
                      <Button size="small" variant="transparent" className="text-ui-fg-subtle">
                        {t("eventLog.event.copyMessage")}
                      </Button>
                    </Copy>
                  }
                >
                  <div className="px-6 py-4">
                    <Text size="small" className="text-ui-fg-base whitespace-pre-wrap" style={{ overflowWrap: "anywhere" }}>
                      {message}
                    </Text>
                  </div>
                </Section>

                <Section title={t("eventLog.columns.event")}>
                  <Row label={t("eventLog.columns.event")}>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {present.definition(event)?.label ? (
                        <>
                          <FilterLink title={t("eventLog.event.showAllEvent")} onClick={() => filter("event", event.event)}>
                            {present.label(event)}
                          </FilterLink>
                          <Badge size="2xsmall" color="grey" className="font-mono">
                            {event.event}
                          </Badge>
                        </>
                      ) : (
                        <FilterLink title={t("eventLog.event.showAllEvent")} onClick={() => filter("event", event.event)} mono>
                          {event.event}
                        </FilterLink>
                      )}
                    </div>
                  </Row>
                  <Row label={t("eventLog.columns.level")}>
                    <LevelText level={event.level} />
                  </Row>
                  <Row label={t("eventLog.columns.time")}>
                    {fullTime(event.time)} <span className="text-ui-fg-muted ml-1">{ago(event.time)}</span>
                  </Row>
                  <Row label={t("eventLog.columns.source")}>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {event.source ? (
                        <FilterLink title={t("eventLog.event.showAllSource")} onClick={() => filter("source", event.source!)}>
                          {sourceName(event.source)}
                        </FilterLink>
                      ) : (
                        "—"
                      )}
                      {event.instance_id && (
                        <FilterLink title={t("eventLog.event.showAllInstance")} onClick={() => filter("instance", event.instance_id!)} mono>
                          <Badge size="2xsmall" color="grey" className="text-ui-fg-interactive font-mono">
                            {event.instance_id}
                          </Badge>
                        </FilterLink>
                      )}
                    </div>
                  </Row>
                  {event.status && (
                    <Row label={t("eventLog.event.status")}>
                      <StatusBadge color={STATUS_COLOR[event.status] ?? "grey"}>
                        {t(`eventLog.status.${event.status}`, { defaultValue: event.status })}
                      </StatusBadge>
                    </Row>
                  )}
                  {event.duration_ms != null && <Row label={t("eventLog.event.duration")}>{duration(event.duration_ms)}</Row>}
                  <Row label={t("eventLog.event.run")}>
                    {event.run_id ? (
                      <span className="inline-flex max-w-full items-center gap-x-1">
                        <FilterLink title={t("eventLog.event.showRun")} onClick={() => filter("run", event.run_id!)} mono>
                          {event.run_id}
                        </FilterLink>
                        <Copy content={event.run_id} className="text-ui-fg-muted shrink-0" />
                      </span>
                    ) : (
                      <span className="text-ui-fg-muted">—</span>
                    )}
                  </Row>
                  <Row label={t("eventLog.event.id")}>
                    <CopyableId value={event.id} />
                  </Row>
                </Section>

                <Section title={t("eventLog.event.attributes")}>
                  {attributes.length ? (
                    attributes.map((attribute) => (
                      <Row key={attribute.key} label={attribute.label}>
                        <AttributeValue value={attribute.value} def={attribute.def} attrKey={attribute.key} />
                      </Row>
                    ))
                  ) : (
                    <div className="px-6 py-3">
                      <Text size="small" leading="compact" className="text-ui-fg-muted">
                        {t("eventLog.event.noAttributes")}
                      </Text>
                    </div>
                  )}
                </Section>

                <Section
                  title={t("eventLog.event.around")}
                  actions={
                    <Button
                      size="small"
                      variant="transparent"
                      className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
                      onClick={() => onShowAround(event)}
                    >
                      {t("eventLog.event.showInTable")}
                    </Button>
                  }
                >
                  {(context.data ?? []).map((item) => (
                    <div
                      key={item.id}
                      className={clx("flex items-baseline gap-x-3 px-6 py-2", item.id === event.id && "bg-ui-bg-subtle")}
                    >
                      <span className="txt-compact-xsmall text-ui-fg-subtle shrink-0 font-mono">
                        {time(item.time, { ms: true }).split(", ").pop()}
                      </span>
                      <LevelText level={item.level} className="shrink-0" />
                      <Text size="small" leading="compact" className="min-w-0 truncate">
                        {present.message(item)}
                        {item.id === event.id && <span className="text-ui-fg-muted"> · {t("eventLog.event.thisEvent")}</span>}
                      </Text>
                    </div>
                  ))}
                  {context.isLoading && (
                    <div className="px-6 py-3">
                      <Text size="small" className="text-ui-fg-muted">
                        {t("eventLog.event.loading")}
                      </Text>
                    </div>
                  )}
                </Section>
              </Tabs.Content>
            </Tabs>
          )}
        </Drawer.Body>
        {event && (
          <Drawer.Footer>
            <Button size="small" variant="secondary" className="w-full" onClick={copyJson}>
              <SquareTwoStack />
              {copied ? t("eventLog.event.copied") : t("eventLog.event.copyJson")}
            </Button>
          </Drawer.Footer>
        )}
      </Drawer.Content>
    </Drawer>
  )
}
