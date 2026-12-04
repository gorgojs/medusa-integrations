import { CheckMini, ChevronUpDown } from "@medusajs/icons"
import { Button, DropdownMenu, Input, Label, Popover, Text, clx } from "@medusajs/ui"
import { forwardRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { PERIOD_KEYS, type Period, type PeriodKey } from "../../lib/period"

/** A small field-like button: "Period  Last 24 hours ⇅", as the selects of Admin's filter bars. */
const FieldButton = forwardRef<
  HTMLButtonElement,
  { label: string; value: ReactNode; disabled?: boolean } & React.ComponentProps<"button">
>(({ label, value, disabled, className, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    disabled={disabled}
    className={clx(
      "bg-ui-bg-field shadow-buttons-neutral txt-compact-small hover:bg-ui-bg-field-hover flex h-7 items-center gap-x-1.5 rounded-md px-2 outline-none",
      "focus-visible:shadow-borders-interactive-with-active disabled:bg-ui-bg-disabled disabled:text-ui-fg-disabled disabled:cursor-not-allowed",
      className
    )}
    {...props}
  >
    <span className={disabled ? "text-ui-fg-disabled" : "text-ui-fg-muted"}>{label}</span>
    <span className={clx("max-w-40 truncate", disabled ? "text-ui-fg-disabled" : "text-ui-fg-base")}>{value}</span>
    <ChevronUpDown className="text-ui-fg-muted" />
  </button>
))
FieldButton.displayName = "FieldButton"

/** `2026-11-16T16:30` for a `datetime-local` input, in the browser's zone. */
function toLocalInput(iso: string | undefined): string {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function fromLocalInput(value: string): string | undefined {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

/**
 * The period of the table: Live, the sliding presets, a custom range from and to. While a run is
 * filtered the run sets the time, so the picker is off and reads "Whole run".
 */
export const PeriodPicker = ({
  period,
  live,
  onLive,
  onPreset,
  onCustom,
}: {
  period: Period
  live: boolean
  onLive: () => void
  onPreset: (key: PeriodKey) => void
  onCustom: (start: string | undefined, end: string | undefined) => void
}) => {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const format = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })

  const value =
    period.kind === "run"
      ? t("eventLog.period.wholeRun")
      : live
        ? t("eventLog.period.live")
        : period.kind === "preset"
          ? t(`eventLog.period.presets.${period.key}`)
          : `${period.start ? format.format(new Date(period.start)) : "…"} – ${period.end ? format.format(new Date(period.end)) : t("eventLog.period.now")}`

  const item = (key: string, label: string, checked: boolean, onSelect: () => void, extra?: ReactNode) => (
    <button
      key={key}
      type="button"
      className="hover:bg-ui-bg-component-hover txt-compact-small flex w-full items-center gap-x-2 rounded-md px-2 py-1.5 text-left outline-none focus-visible:bg-ui-bg-component-hover"
      onClick={() => {
        onSelect()
        setOpen(false)
      }}
    >
      <span className="flex size-4 items-center justify-center">{checked && <CheckMini />}</span>
      <span className="flex-1">{label}</span>
      {extra}
    </button>
  )

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setFrom(toLocalInput(period.kind === "custom" ? period.start : undefined))
          setTo(toLocalInput(period.kind === "custom" ? period.end : undefined))
        }
      }}
    >
      <Popover.Trigger asChild disabled={period.kind === "run"}>
        <FieldButton
          label={t("eventLog.period.label")}
          value={value}
          disabled={period.kind === "run"}
          title={period.kind === "run" ? t("eventLog.period.wholeRunHint") : undefined}
        />
      </Popover.Trigger>
      <Popover.Content align="start" className="w-64 p-1">
        {item("live", t("eventLog.period.live"), live, onLive, <span className="bg-ui-tag-green-icon size-1.5 rounded-full" />)}
        {PERIOD_KEYS.map((key) =>
          item(key, t(`eventLog.period.presets.${key}`), !live && period.kind === "preset" && period.key === key, () => onPreset(key))
        )}
        <div className="border-ui-border-base mt-1 flex flex-col gap-y-2 border-t px-2 pb-2 pt-3">
          <Text size="xsmall" leading="compact" className="text-ui-fg-subtle" weight="plus">
            {t("eventLog.period.custom")}
          </Text>
          <div className="grid items-center gap-x-2 gap-y-2" style={{ gridTemplateColumns: "auto 1fr" }}>
            <Label size="xsmall" htmlFor="event-log-from" className="text-ui-fg-subtle">
              {t("eventLog.period.from")}
            </Label>
            <Input id="event-log-from" size="small" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
            <Label size="xsmall" htmlFor="event-log-to" className="text-ui-fg-subtle">
              {t("eventLog.period.to")}
            </Label>
            <Input
              id="event-log-to"
              size="small"
              type="datetime-local"
              value={to}
              placeholder={t("eventLog.period.now")}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <div className="flex justify-end">
            <Button
              size="small"
              variant="secondary"
              disabled={!from}
              onClick={() => {
                onCustom(fromLocalInput(from), fromLocalInput(to))
                setOpen(false)
              }}
            >
              {t("eventLog.period.apply")}
            </Button>
          </div>
        </div>
      </Popover.Content>
    </Popover>
  )
}

/** A quick filter in the bar, "Source  All": several values at once, "All" clears them. */
export const QuickFilter = ({
  label,
  options,
  selected,
  onChange,
}: {
  label: string
  options: { value: string; label: string }[]
  selected: string[]
  onChange: (values: string[]) => void
}) => {
  const { t } = useTranslation()
  const names = options.filter((o) => selected.includes(o.value)).map((o) => o.label)
  const value = !selected.length
    ? t("eventLog.filters.all")
    : selected.length === 1
      ? (names[0] ?? selected[0])
      : t("eventLog.filters.selected", { count: selected.length })
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <FieldButton label={label} value={value} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" className="max-h-[320px] min-w-48 overflow-y-auto">
        <DropdownMenu.CheckboxItem checked={!selected.length} onSelect={() => onChange([])}>
          {t("eventLog.filters.all")}
        </DropdownMenu.CheckboxItem>
        <DropdownMenu.Separator />
        {options.map((option) => (
          <DropdownMenu.CheckboxItem
            key={option.value}
            checked={selected.includes(option.value)}
            // Several can be picked without the menu closing after each.
            onSelect={(e) => {
              e.preventDefault()
              onChange(
                selected.includes(option.value) ? selected.filter((v) => v !== option.value) : [...selected, option.value]
              )
            }}
          >
            {option.label}
          </DropdownMenu.CheckboxItem>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}
