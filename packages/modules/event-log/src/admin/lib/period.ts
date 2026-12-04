/** Sliding periods the picker offers, by their key in the URL (`?period=7d`). */
export const PERIODS = {
  "15m": 15 * 60_000,
  "1h": 3_600_000,
  "24h": 86_400_000,
  "7d": 7 * 86_400_000,
  "30d": 30 * 86_400_000,
} as const

export type PeriodKey = keyof typeof PERIODS
export const PERIOD_KEYS = Object.keys(PERIODS) as PeriodKey[]
export const DEFAULT_PERIOD: PeriodKey = "24h"

/**
 * What the table reads: a sliding period up to now, a custom range, or a whole run, whose events
 * set the time themselves.
 */
export type Period =
  | { kind: "preset"; key: PeriodKey }
  | { kind: "custom"; start?: string; end?: string }
  | { kind: "run" }

export function isPeriodKey(value: string | null): value is PeriodKey {
  return !!value && value in PERIODS
}

export function readPeriod(params: URLSearchParams): Period {
  if (params.get("run_id")) return { kind: "run" }
  const start = params.get("start") ?? undefined
  const end = params.get("end") ?? undefined
  if (start || end) return { kind: "custom", start, end }
  const key = params.get("period")
  return { kind: "preset", key: isPeriodKey(key) ? key : DEFAULT_PERIOD }
}

/** The period as the API's `start` and `end`, a sliding one counted back from `now`. */
export function periodRange(period: Period, now: number): { start?: string; end?: string } {
  if (period.kind === "run") return {}
  if (period.kind === "custom") return { start: period.start, end: period.end }
  return { start: new Date(now - PERIODS[period.key]).toISOString() }
}

/** The next wider preset, for "Show last 7 days" when the current period finds nothing. */
export function widerPeriod(period: Period): PeriodKey | undefined {
  if (period.kind !== "preset") return DEFAULT_PERIOD
  return PERIOD_KEYS[PERIOD_KEYS.indexOf(period.key) + 1]
}
