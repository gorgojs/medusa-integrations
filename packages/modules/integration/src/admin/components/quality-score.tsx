import { useEffect, useRef, useState, type PointerEvent } from "react"
import { CheckCircleSolid, MinusCircle, VerifiedBadge, XCircleSolid } from "@medusajs/icons"
import { Popover, Text, clx } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { CatalogQuality } from "../../types"

/** The docs are in English and Russian, each on its own domain. */
const docsUrl = (language: string) =>
  language.startsWith("ru")
    ? "https://docs.gorgojs.ru/resources/plugin-catalog#индекс-качества"
    : "https://docs.gorgojs.com/resources/plugin-catalog#quality-score"

const formatDate = (language: string, value: string) => {
  try {
    return new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value))
  } catch {
    return value.slice(0, 10)
  }
}

/** The order of the groups is the one of gorgojs.com. */
const GROUPS = ["secure", "compatible", "maintained", "documented"] as const

const STATUS_ICON = { pass: CheckCircleSolid, fail: XCircleSolid, unverified: MinusCircle }
const STATUS_COLOR = {
  pass: "text-ui-tag-green-icon",
  fail: "text-ui-tag-orange-icon",
  unverified: "text-ui-fg-subtle",
}
const SEGMENT = {
  pass: "bg-ui-fg-disabled",
  fail: "bg-ui-border-base",
  unverified: "border border-ui-fg-disabled",
}

/** At 4/4 the blue badge with "Excellent", otherwise a segment per group and the fraction. */
const Mark = ({ quality }: { quality: CatalogQuality }) => {
  const { t } = useTranslation("gorgo")
  const passed = GROUPS.filter((group) => quality.groups[group].status === "pass").length
  return (
    <span className="txt-compact-small text-ui-fg-subtle flex items-center gap-x-1.5 whitespace-nowrap">
      {passed === GROUPS.length ? (
        <VerifiedBadge className="shrink-0" />
      ) : (
        <span aria-hidden className="flex shrink-0 items-center gap-x-0.5">
          {GROUPS.map((group) => (
            <span
              key={group}
              className={clx("h-1 w-2.5 rounded-[2px]", SEGMENT[quality.groups[group].status])}
            />
          ))}
        </span>
      )}
      <span className="tabular-nums">
        {passed === GROUPS.length && `${t("integration.browse.quality.excellent")} · `}
        {passed}/{GROUPS.length}
      </span>
    </span>
  )
}

/**
 * The Quality Score with its details, as on gorgojs.com: a mouse opens them on hover, a keypress or
 * a tap on press. The criteria inside a group stay on the site, here are the groups and the counts.
 */
export const QualityScore = ({ quality }: { quality: CatalogQuality }) => {
  const { t, i18n } = useTranslation("gorgo")
  const [open, setOpen] = useState(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const hovered = useRef(false)
  useEffect(() => () => clearTimeout(closeTimer.current), [])

  const show = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return
    clearTimeout(closeTimer.current)
    if (!open) hovered.current = true
    setOpen(true)
  }
  const hide = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return
    clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => {
      hovered.current = false
      setOpen(false)
    }, 150)
  }

  const groups = GROUPS.map((id) => ({ id, ...quality.groups[id] }))
  const sum = (key: "passed" | "total" | "notChecked") =>
    groups.reduce((total, group) => total + group[key], 0)

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        hovered.current = false
        setOpen(next)
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          onPointerEnter={show}
          onPointerLeave={hide}
          onClick={(event) => {
            // A click on a mark the hover has already opened would close it again.
            if (event.detail > 0 && hovered.current && open) event.preventDefault()
          }}
          className="focus-visible:shadow-borders-focus shrink-0 cursor-default rounded-md outline-none"
        >
          <span className="sr-only">{t("integration.browse.quality.title")}: </span>
          <Mark quality={quality} />
        </button>
      </Popover.Trigger>
      <Popover.Content
        align="end"
        collisionPadding={16}
        onPointerEnter={show}
        onPointerLeave={hide}
        onOpenAutoFocus={(event) => {
          if (hovered.current) event.preventDefault()
        }}
        className="w-[320px] max-w-[calc(100vw-32px)] p-0"
      >
        <div className="flex flex-col gap-y-3 p-4">
          <div className="flex flex-col gap-y-1">
            <div className="flex items-center justify-between gap-x-3">
              <Text size="small" leading="compact" weight="plus">
                {t("integration.browse.quality.title")}
              </Text>
              <Mark quality={quality} />
            </div>
            <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
              {t("integration.browse.quality.summary", { passed: sum("passed"), total: sum("total") })}
              {sum("notChecked") > 0 &&
                ` · ${t("integration.browse.quality.notChecked", { count: sum("notChecked") })}`}
            </Text>
          </div>
          <Text size="small" className="text-ui-fg-subtle">
            {t("integration.browse.quality.about")}
          </Text>
          <ul className="flex flex-col gap-y-2">
            {groups.map((group) => {
              const Icon = STATUS_ICON[group.status]
              return (
                <li key={group.id} className="txt-compact-small flex items-center gap-x-2">
                  <Icon className={clx("shrink-0", STATUS_COLOR[group.status])} />
                  <span className="text-ui-fg-subtle flex-1">{t(`integration.browse.quality.groups.${group.id}`)}</span>
                  <span className="txt-compact-xsmall text-ui-fg-muted whitespace-nowrap tabular-nums">
                    {group.passed}/{group.total}
                  </span>
                </li>
              )
            })}
          </ul>
          {quality.version && (
            <Text size="xsmall" className="text-ui-fg-muted">
              {t("integration.browse.quality.checked", {
                version: quality.version,
                medusa: quality.medusa,
                date: formatDate(i18n.language, quality.checkedAt),
              })}
            </Text>
          )}
        </div>
        <div className="border-t px-4 py-3">
          <a
            href={docsUrl(i18n.language)}
            target="_blank"
            rel="noreferrer"
            className="txt-compact-xsmall-plus text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
          >
            {t("integration.browse.quality.learnMore")} →
          </a>
        </div>
      </Popover.Content>
    </Popover>
  )
}
