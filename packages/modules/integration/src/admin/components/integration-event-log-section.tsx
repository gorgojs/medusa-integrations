import { ArrowUpRightOnBox } from "@medusajs/icons"
import { Button, CodeBlock, Container, Drawer, Heading, Text, clx } from "@medusajs/ui"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { readEventLogSlot, useEventLogInstalled, useJournalTimestamp, type EventLogSlotProps } from "../lib/journal"
import { LEVEL_TEXT } from "./event-log/colors"

const EVENT_LOG_DOCS_URL = "https://docs.gorgojs.com/medusa-modules/event-log"
const INSTALL_COMMAND = "npm install @gorgo/medusa-event-log"

/** The level as coloured monospace text, as Settings → Event Log shows it. */
const LevelText = ({ level }: { level: string }) => {
  const { t } = useTranslation("gorgo")
  return (
    <span className={clx("txt-compact-xsmall-plus shrink-0 font-mono leading-5", LEVEL_TEXT[level] ?? "text-ui-fg-subtle")}>
      {t(`integration.eventLog.levels.${level}`, { defaultValue: level })}
    </span>
  )
}

/** One sample event: its name and time, then its level and message. */
const SampleRow = ({ label, time, level, message }: { label: string; time: string; level: string; message: string }) => (
  <li className="flex min-w-0 flex-col gap-y-0.5">
    <div className="flex items-center gap-x-2">
      <Text size="small" leading="compact" weight="plus" className="text-ui-fg-base min-w-0 flex-1 truncate">
        {label}
      </Text>
      <Text size="small" leading="compact" className="text-ui-fg-subtle shrink-0 tabular-nums">
        {time}
      </Text>
    </div>
    <div className="flex items-start gap-x-2">
      <LevelText level={level} />
      <Text size="small" leading="compact" className="text-ui-fg-subtle min-w-0 flex-1 truncate">
        {message}
      </Text>
    </div>
  </li>
)

/** What the section would show: two sample events of the integration. */
const SampleEvents = () => {
  const { t } = useTranslation("gorgo")
  const timestamp = useJournalTimestamp()
  return (
    <ul className="flex flex-col gap-y-3">
      <SampleRow
        label={t("integration.eventLog.notInstalled.sample.finished.label")}
        time={timestamp(new Date(Date.now() - 4 * 60_000).toISOString())}
        level="info"
        message={t("integration.eventLog.notInstalled.sample.finished.message")}
      />
      <SampleRow
        label={t("integration.eventLog.notInstalled.sample.failed.label")}
        time={timestamp(new Date(Date.now() - 12 * 60_000).toISOString())}
        level="warn"
        message={t("integration.eventLog.notInstalled.sample.failed.message")}
      />
    </ul>
  )
}

/** A numbered step: a round number and what to do. */
const Step = ({ n, children }: { n: number; children: ReactNode }) => (
  <li className="flex items-start gap-x-3">
    <span className="bg-ui-bg-subtle border-ui-border-base txt-compact-xsmall-plus text-ui-fg-subtle flex size-5 shrink-0 items-center justify-center rounded-full border">
      {n}
    </span>
    <Text size="small" className="text-ui-fg-base">
      {children}
    </Text>
  </li>
)

/**
 * Why to install the journal and how, opened from the section while the plugin is not installed:
 * a preview of what the section shows, what the journal gives this integration, the three steps
 * and the guide.
 */
const SetupEventLogDrawer = ({ open, onOpenChange, name }: { open: boolean; onOpenChange: (open: boolean) => void; name: string }) => {
  const { t } = useTranslation("gorgo")
  const k = "integration.eventLog.setup"
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading>{t(`${k}.title`)}</Heading>
          </Drawer.Title>
          <Drawer.Description className="sr-only">{t(`${k}.intro`, { name })}</Drawer.Description>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-y-4 overflow-y-auto">
          <div aria-hidden className="bg-ui-bg-subtle border-ui-border-base relative overflow-hidden rounded-lg border px-8 pt-6">
            <div className="bg-ui-bg-base shadow-elevation-card-rest rounded-t-lg">
              <div className="border-ui-border-base border-b px-4 py-3">
                <Text size="small" leading="compact" weight="plus">
                  {t("integration.eventLog.title")}
                </Text>
              </div>
              <div className="px-4 pb-6 pt-3">
                <SampleEvents />
              </div>
            </div>
            {/* Admin builds Tailwind from its own sources, so the gradient goes in `style`. */}
            <div className="absolute inset-x-0 bottom-0 h-12" style={{ background: "linear-gradient(to bottom, transparent, var(--bg-subtle))" }} />
          </div>
          <Text size="small" className="text-ui-fg-base">
            {t(`${k}.intro`, { name })}
          </Text>
          <Text size="small" className="text-ui-fg-subtle">
            {t(`${k}.explain`, { name })}
          </Text>
          <Text size="small" weight="plus" className="text-ui-fg-base">
            {t(`${k}.free`)}
          </Text>
          <Heading level="h3">{t(`${k}.howTo`)}</Heading>
          <ol className="flex flex-col gap-y-3">
            <Step n={1}>{t(`${k}.install`)}</Step>
          </ol>
          <CodeBlock snippets={[{ label: "Terminal", language: "bash", code: INSTALL_COMMAND, hideLineNumbers: true }]}>
            <CodeBlock.Body />
          </CodeBlock>
          <ol start={2} className="flex flex-col gap-y-3">
            <Step n={2}>{t(`${k}.configure`)}</Step>
            <Step n={3}>{t(`${k}.restart`, { name })}</Step>
          </ol>
        </Drawer.Body>
        <Drawer.Footer>
          <Drawer.Close asChild>
            <Button size="small" variant="secondary">
              {t(`${k}.close`)}
            </Button>
          </Drawer.Close>
          <Button size="small" asChild>
            <a href={EVENT_LOG_DOCS_URL} target="_blank" rel="noopener noreferrer">
              {t(`${k}.guide`)}
              <ArrowUpRightOnBox />
            </a>
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

/** The plugin is not installed: what the section would show, faded, the pitch and the way to set it up. */
const NotInstalled = ({ name }: { name: string }) => {
  const { t } = useTranslation("gorgo")
  const [open, setOpen] = useState(false)
  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-x-4 px-6 py-4">
        <Heading level="h2">{t("integration.eventLog.title")}</Heading>
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          {t("integration.eventLog.notInstalled.badge")}
        </Text>
      </div>
      <div className="flex flex-col gap-y-4 px-6 pb-6 pt-4">
        <div aria-hidden className="relative" style={{ opacity: 0.55 }}>
          <SampleEvents />
          {/* Admin builds Tailwind from its own sources, so the gradient goes in `style`. */}
          <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, transparent, var(--bg-base))", opacity: 0.9 }} />
        </div>
        <div className="flex flex-col gap-y-1">
          <Text size="small" leading="compact" weight="plus" className="text-ui-fg-subtle">
            {t("integration.eventLog.notInstalled.title", { name })}
          </Text>
          <Text size="small" className="text-ui-fg-subtle">
            {t("integration.eventLog.notInstalled.description", { name })}
          </Text>
          <div className="flex pt-2">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="txt-compact-small-plus text-ui-fg-interactive hover:text-ui-fg-interactive-hover outline-none focus-visible:underline"
            >
              {t("integration.eventLog.notInstalled.setup")}
            </button>
          </div>
        </div>
      </div>
      <SetupEventLogDrawer open={open} onOpenChange={setOpen} name={name} />
    </Container>
  )
}

/** A version of the plugin without the section: the way to its page, narrowed to this integration. */
const OpenEventLog = ({ identifier, instanceId }: { identifier: string; instanceId: string | null }) => {
  const { t } = useTranslation("gorgo")
  const query = new URLSearchParams({ source: `integration:${identifier}`, instance: instanceId ?? "" })
  return (
    <Container className="flex items-center justify-between gap-x-4 px-6 py-4">
      <Heading level="h2">{t("integration.eventLog.title")}</Heading>
      <Button size="small" variant="secondary" asChild>
        <Link to={`/settings/event-log?${query}`}>{t("integration.eventLog.open")}</Link>
      </Button>
    </Container>
  )
}

/**
 * The integration's journal on its page. `@gorgo/medusa-event-log` draws it through its slot; this
 * module draws only what it can without the plugin: the pitch and the setup while the plugin is not
 * installed, and a link to its page for a version without the slot.
 */
export const IntegrationEventLogSection = ({ instanceId: given, ...rest }: EventLogSlotProps) => {
  const slot = readEventLogSlot()
  const installed = useEventLogInstalled(!slot)
  // The descriptor names a registration without an `id` the instance `default` (`DEFAULT_INSTANCE_ID`),
  // but its events are written without an instance, and the journal reads them that way.
  const props = { ...rest, instanceId: given === "default" ? null : given }
  if (slot) return <slot.Component {...props} />
  if (installed === undefined) return null
  return installed ? <OpenEventLog identifier={props.identifier} instanceId={props.instanceId} /> : <NotInstalled name={props.name} />
}
