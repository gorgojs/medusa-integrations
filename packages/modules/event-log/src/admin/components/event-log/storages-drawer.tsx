import { CheckCircleSolid, ChevronUpDown, ExclamationCircleSolid } from "@medusajs/icons"
import { Badge, Button, Drawer, DropdownMenu, StatusBadge, Text, clx } from "@medusajs/ui"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useLogStorages, useRelativeTime, useTestStorage } from "../../lib/event-log"
import type { LogStorageCheckStep, LogStorageState } from "../../../types"
import type { AdminLogStorageTestResponse } from "../../../types/http"

/** Where a new storage is described. */
export const STORAGES_DOCS_URL = "https://docs.gorgojs.com/medusa-modules/event-log"

export type StorageStatus = "off" | "failing" | "ok"

export function storageStatus(storage: LogStorageState): StorageStatus {
  if (!storage.enabled) return "off"
  if (storage.last_error && (!storage.last_success_at || storage.last_error.at > storage.last_success_at)) return "failing"
  return "ok"
}

const STATUS_COLOR = { off: "grey", failing: "red", ok: "green" } as const
export const STATUS_DOT = { off: "bg-ui-tag-neutral-icon", failing: "bg-ui-tag-red-icon", ok: "bg-ui-tag-green-icon" } as const

/**
 * The storage the table reads, in the page header: a dot for how it is doing, the other readable
 * storages to switch to, and the way to the storages panel.
 */
export const StorageMenu = ({
  current,
  onPick,
  onManage,
}: {
  current: string | undefined
  onPick: (id: string, isDefault: boolean) => void
  onManage: () => void
}) => {
  const { t } = useTranslation()
  const { data } = useLogStorages()
  const storages = data?.storages ?? []
  if (!storages.length) return null
  const readable = storages.filter((s) => s.readable)
  const shown = readable.find((s) => s.id === current) ?? readable.find((s) => s.is_default) ?? storages[0]
  const failing = storages.some((s) => storageStatus(s) === "failing")
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <Button size="small" variant="secondary" aria-label={t("eventLog.storages.pick")}>
          <span className={clx("size-2 rounded-full", STATUS_DOT[failing ? "failing" : storageStatus(shown)])} aria-hidden />
          <span className="font-mono">{shown.id}</span>
          <ChevronUpDown className="text-ui-fg-muted" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" className="min-w-56">
        {readable.length > 1 && (
          <>
            <DropdownMenu.Label>{t("eventLog.storages.readFrom")}</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={shown.id} onValueChange={(id) => onPick(id, !!readable.find((s) => s.id === id)?.is_default)}>
              {readable.map((storage) => (
                <DropdownMenu.RadioItem key={storage.id} value={storage.id}>
                  <span className={clx("mr-2 size-2 rounded-full", STATUS_DOT[storageStatus(storage)])} aria-hidden />
                  <span className="font-mono">{storage.id}</span>
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>
            <DropdownMenu.Separator />
          </>
        )}
        <DropdownMenu.Item onSelect={onManage}>{t("eventLog.storages.manage")}</DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid items-start gap-x-3" style={{ gridTemplateColumns: "120px minmax(0,1fr)" }}>
    <Text size="small" leading="compact" className="text-ui-fg-subtle">
      {label}
    </Text>
    <div className="txt-compact-small text-ui-fg-base min-w-0" style={{ overflowWrap: "anywhere" }}>
      {children}
    </div>
  </div>
)

const Note = ({ tone, children }: { tone: "orange" | "red"; children: ReactNode }) => (
  <div className="bg-ui-bg-subtle flex items-start gap-x-2 rounded-md px-3 py-2">
    <span
      className={clx("mt-1.5 size-2 shrink-0 rounded-sm", tone === "red" ? "bg-ui-tag-red-icon" : "bg-ui-tag-orange-icon")}
      aria-hidden
    />
    <Text size="small" leading="compact" className="text-ui-fg-subtle">
      {children}
    </Text>
  </div>
)

const STEP_ICON: Record<LogStorageCheckStep["state"], ReactNode> = {
  ok: <CheckCircleSolid className="text-ui-tag-green-icon" />,
  failed: <ExclamationCircleSolid className="text-ui-tag-red-icon" />,
  skipped: <span className="border-ui-fg-muted block rounded-full border border-dashed" style={{ width: 12, height: 12 }} />,
}

/** The three steps of a check, each with what it took or why it failed. */
const CheckResult = ({ result }: { result: AdminLogStorageTestResponse }) => {
  const { t } = useTranslation()
  const seconds = (ms: number | undefined) => t("eventLog.storages.check.seconds", { s: ((ms ?? 0) / 1000).toFixed(1) })
  const detail = (step: LogStorageCheckStep): ReactNode => {
    if (step.state === "failed") return <span className="font-mono">{step.detail}</span>
    if (step.state === "skipped") {
      if (step.step === "written" && result.steps[0]?.state === "failed") return t("eventLog.storages.check.queueWaits")
      if (step.step === "found" && result.steps[1]?.state === "ok") return t("eventLog.storages.check.notReadable")
      return null
    }
    if (step.step === "reachable") return t("eventLog.storages.check.answeredIn", { ms: step.ms ?? 0 })
    if (step.step === "written") return <span className="font-mono">event_log.test_sent · {result.event_id}</span>
    return t("eventLog.storages.check.foundHint")
  }
  return (
    <div className="bg-ui-bg-subtle border-ui-border-base flex flex-col gap-y-2 border-t px-4 py-3">
      <Text size="small" leading="compact" weight="plus">
        {result.ok ? t("eventLog.storages.check.works") : t("eventLog.storages.check.broken")}
      </Text>
      {result.steps.map((step) => (
        <div key={step.step} className="flex items-start gap-x-2">
          <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">{STEP_ICON[step.state]}</span>
          <div className="flex min-w-0 flex-col">
            <Text size="small" leading="compact" weight="plus" className={step.state === "skipped" ? "text-ui-fg-muted" : undefined}>
              {t(`eventLog.storages.check.steps.${step.step}.${step.state}`, {
                time: seconds(step.ms),
              })}
            </Text>
            {detail(step) && (
              <Text size="small" leading="compact" className="text-ui-fg-subtle" style={{ overflowWrap: "anywhere" }}>
                {detail(step)}
              </Text>
            )}
          </div>
        </div>
      ))}
      {!result.ok && !result.steps.length && result.detail && (
        <Text size="small" leading="compact" className="text-ui-fg-error">
          {result.detail}
        </Text>
      )}
    </div>
  )
}

const StorageCard = ({ storage }: { storage: LogStorageState }) => {
  const { t, i18n } = useTranslation()
  const ago = useRelativeTime()
  const test = useTestStorage()
  const [result, setResult] = useState<{ value: AdminLogStorageTestResponse; at: number }>()
  const number = new Intl.NumberFormat(i18n.language)
  const state = storageStatus(storage)
  const local = storage.provider === "event-log-local"

  const runCheck = () =>
    test.mutate(storage.id, {
      onSuccess: (value) => setResult({ value, at: Date.now() }),
      onError: (error) =>
        setResult({ value: { ok: false, detail: error.message, event_id: null, steps: [] }, at: Date.now() }),
    })

  return (
    <div className="border-ui-border-base shrink-0 overflow-hidden rounded-lg border">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Text size="small" leading="compact" weight="plus" className="font-mono">
            {storage.id}
          </Text>
          <Badge size="2xsmall" color="grey" className="font-mono">
            {storage.provider}
          </Badge>
          {storage.is_default && (
            <Badge size="2xsmall" color="grey">
              {t("eventLog.storages.default")}
            </Badge>
          )}
        </div>
        <StatusBadge color={STATUS_COLOR[state]}>{t(`eventLog.storages.${state}`)}</StatusBadge>
      </div>
      <div className="flex flex-col gap-y-1.5 px-4 pb-3">
        {storage.address && (
          <Fact label={t("eventLog.storages.facts.address")}>
            <span className="txt-compact-xsmall font-mono">{storage.address}</span>
          </Fact>
        )}
        <Fact label={t("eventLog.storages.facts.keeps")}>
          {t("eventLog.storages.keepsLevel", { level: t(`eventLog.levels.${storage.level}`) })}
        </Fact>
        {local && storage.kept != null && storage.capacity != null && (
          <Fact label={t("eventLog.storages.facts.kept")}>
            {t("eventLog.storages.keptInMemory", { kept: number.format(storage.kept), capacity: number.format(storage.capacity) })}
          </Fact>
        )}
        {storage.enabled && (
          <Fact label={t("eventLog.storages.facts.sent")}>
            {t("eventLog.storages.sent", {
              count: storage.sent,
              formatted: number.format(storage.sent),
              last: storage.last_success_at ? ago(storage.last_success_at) : t("eventLog.storages.never"),
            })}
          </Fact>
        )}
        {storage.enabled && !local && (
          <Fact label={t("eventLog.storages.facts.queue")}>
            {t("eventLog.storages.queue", { queued: number.format(storage.queued), dropped: number.format(storage.dropped) })}
          </Fact>
        )}
        {storage.detail && <Note tone="orange">{storage.detail}</Note>}
        {local && !storage.detail && <Note tone="orange">{t("eventLog.storages.localNote")}</Note>}
        {state === "failing" && storage.last_error && (
          <Note tone="red">
            {t("eventLog.storages.lastError", { time: ago(storage.last_error.at), message: storage.last_error.message })}
          </Note>
        )}
        <div className="flex items-center gap-x-2 pt-1.5">
          <Button size="small" variant="secondary" isLoading={test.isPending} disabled={!storage.enabled} onClick={runCheck}>
            {result ? t("eventLog.storages.checkAgain") : t("eventLog.storages.check.button")}
          </Button>
          <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
            {test.isPending ? t("eventLog.storages.check.running") : result ? t("eventLog.storages.checkedAt", { time: ago(new Date(result.at).toISOString()) }) : null}
          </Text>
        </div>
      </div>
      {result && !test.isPending && <CheckResult result={result.value} />}
    </div>
  )
}

/**
 * Where the journal is written: a card per storage with where it is, what it keeps, what it sent
 * and what waits, and a check that writes a test event and finds it again. Read-only: storages
 * are set in `medusa-config.ts`.
 */
export const StoragesDrawer = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const { t } = useTranslation()
  const { data } = useLogStorages()
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>{t("eventLog.storages.title")}</Drawer.Title>
          <Drawer.Description>{t("eventLog.storages.subtitle")}</Drawer.Description>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-y-3 overflow-y-auto p-4">
          {(data?.storages ?? []).map((storage) => (
            <StorageCard key={storage.id} storage={storage} />
          ))}
        </Drawer.Body>
        <Drawer.Footer className="justify-between">
          <a
            href={STORAGES_DOCS_URL}
            target="_blank"
            rel="noreferrer noopener"
            className="txt-compact-small-plus text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
          >
            {t("eventLog.storages.howToAdd")}
          </a>
          <Drawer.Close asChild>
            <Button size="small" variant="secondary">
              {t("eventLog.storages.close")}
            </Button>
          </Drawer.Close>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}
