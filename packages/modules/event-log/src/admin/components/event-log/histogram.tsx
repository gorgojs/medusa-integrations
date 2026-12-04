import { Badge, Skeleton, Text, Tooltip, clx } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { AdminLogHistogramResponse } from "../../../types/http"
import { LEVEL_BAR } from "./colors"
import { LevelText } from "./level-text"

const HEIGHT = 40
const TICKS = 6

type Bucket = AdminLogHistogramResponse["buckets"][number]

const total = (bucket: Bucket) => Object.values(bucket.counts).reduce<number>((sum, n) => sum + (n ?? 0), 0)

/**
 * Events per level over the period, above the table: totals by level, one stacked bar per slice,
 * and a few times under it. A click on a bar narrows the period to its slice.
 */
export const LogHistogram = ({
  data,
  isLoading,
  live,
  onPickRange,
}: {
  data: AdminLogHistogramResponse | undefined
  isLoading: boolean
  /** The period ends now: the last tick reads "Now". */
  live: boolean
  onPickRange: (start: string, end: string) => void
}) => {
  const { t, i18n } = useTranslation()
  if (!data && isLoading) {
    return (
      <div className="flex flex-col gap-y-2 px-6 py-4">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="w-full" style={{ height: HEIGHT }} />
      </div>
    )
  }
  if (!data || data.state !== "ok" || !data.buckets.length) return null

  const buckets = data.buckets
  const max = Math.max(1, ...buckets.map(total))
  const sums: Record<string, number> = {}
  for (const bucket of buckets) {
    for (const [level, n] of Object.entries(bucket.counts)) sums[level] = (sums[level] ?? 0) + (n ?? 0)
  }
  const all = Object.values(sums).reduce((a, b) => a + b, 0)
  const number = new Intl.NumberFormat(i18n.language)
  const span = new Date(data.end).getTime() - new Date(data.start).getTime()
  const tick = new Intl.DateTimeFormat(i18n.language, {
    ...(span > 2 * 86_400_000 ? { day: "numeric", month: "short" } : {}),
    ...(span <= 7 * 86_400_000 ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : {}),
    ...(data.step_ms < 60_000 ? { second: "2-digit" } : {}),
  })
  const slice = new Intl.DateTimeFormat(i18n.language, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    ...(data.step_ms < 60_000 ? { second: "2-digit" } : {}),
    hourCycle: "h23",
  })
  const every = Math.max(1, Math.round(buckets.length / TICKS))

  return (
    <div className="flex flex-col gap-y-2 px-6 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Text size="small" leading="compact" weight="plus">
          {t("eventLog.chart.total", { count: all, formatted: number.format(all) })}
        </Text>
        {LEVEL_BAR.filter(([level]) => sums[level]).map(([level]) => (
          <span key={level} className="flex items-center gap-x-1">
            <LevelText level={level} />
            <Badge size="2xsmall" color="grey">
              {number.format(sums[level])}
            </Badge>
          </span>
        ))}
      </div>
      <div className="flex w-full items-end gap-x-px" style={{ height: HEIGHT }} role="img" aria-label={t("eventLog.chart.label")}>
        {buckets.map((bucket) => {
          const n = total(bucket)
          const from = new Date(bucket.time)
          const to = new Date(from.getTime() + data.step_ms)
          return (
            <Tooltip
              key={bucket.time}
              content={
                <div className="flex flex-col gap-y-0.5">
                  <span>
                    {slice.format(from)} – {slice.format(to)}
                  </span>
                  {n ? (
                    LEVEL_BAR.filter(([level]) => bucket.counts[level as keyof typeof bucket.counts]).map(([level]) => (
                      <span key={level}>
                        {t(`eventLog.levels.${level}`)}: {number.format(bucket.counts[level as keyof typeof bucket.counts] ?? 0)}
                      </span>
                    ))
                  ) : (
                    <span>{t("eventLog.chart.none")}</span>
                  )}
                </div>
              }
            >
              <button
                type="button"
                className={clx("flex h-full min-w-0 flex-1 flex-col-reverse rounded-sm", n ? "hover:opacity-80" : "cursor-default")}
                disabled={!n}
                onClick={() => onPickRange(from.toISOString(), to.toISOString())}
                aria-label={slice.format(from)}
              >
                {n === 0 ? (
                  <span className="bg-ui-border-base w-full rounded-sm" style={{ height: 2 }} />
                ) : (
                  LEVEL_BAR.map(([level, className]) => {
                    const count = bucket.counts[level as keyof typeof bucket.counts] ?? 0
                    if (!count) return null
                    // At least 2 px, so one error among thousands still shows.
                    return <span key={level} className={clx("w-full", className)} style={{ height: Math.max(2, (count / max) * HEIGHT) }} />
                  })
                )}
              </button>
            </Tooltip>
          )
        })}
      </div>
      <div className="text-ui-fg-muted txt-compact-xsmall flex justify-between">
        {buckets
          .filter((_, i) => i % every === 0)
          .map((bucket) => (
            <span key={bucket.time}>{tick.format(new Date(bucket.time))}</span>
          ))}
        <span>{live ? t("eventLog.chart.now") : tick.format(new Date(data.end))}</span>
      </div>
    </div>
  )
}
