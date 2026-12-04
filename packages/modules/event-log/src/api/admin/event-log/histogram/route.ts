import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { LogHistogramBucket, LogLevel } from "../../../../types"
import type { AdminLogHistogramResponse } from "../../../../types/http"
import { eventLogService, readLogQuery, unavailableState } from "../_helpers"
import type { AdminGetEventLogParamsType } from "../validators"

/** Slice lengths the chart picks from, so its axis reads in round minutes, hours and days. */
const STEPS_MS = [
  1_000, 2_000, 5_000, 10_000, 15_000, 30_000,
  60_000, 2 * 60_000, 5 * 60_000, 10 * 60_000, 15 * 60_000, 30 * 60_000,
  3_600_000, 2 * 3_600_000, 3 * 3_600_000, 6 * 3_600_000, 12 * 3_600_000,
  86_400_000, 2 * 86_400_000, 7 * 86_400_000,
]
/** About this many bars fit the width of the table. */
const TARGET_BUCKETS = 60
const DAY_MS = 86_400_000

/** The shortest round step that keeps the chart within about `TARGET_BUCKETS` bars. */
export function histogramStep(spanMs: number): number {
  return STEPS_MS.find((step) => spanMs / step <= TARGET_BUCKETS) ?? STEPS_MS[STEPS_MS.length - 1]
}

/** Every slice of the period, with what the storage counted in it and zeros elsewhere. */
export function fillBuckets(found: LogHistogramBucket[], start: number, end: number, step: number): LogHistogramBucket[] {
  const byTime = new Map(found.map((bucket) => [new Date(bucket.time).getTime(), bucket.counts]))
  const buckets: LogHistogramBucket[] = []
  for (let time = Math.floor(start / step) * step; time <= end; time += step) {
    buckets.push({ time: new Date(time).toISOString(), counts: (byTime.get(time) ?? {}) as Partial<Record<LogLevel, number>> })
  }
  return buckets
}

/**
 * Events per level over the period of the table's filters, for the volume chart above it. Without
 * `start` the last 24 hours. Takes the list's filters; its page, order and cursor are ignored.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse<AdminLogHistogramResponse>) => {
  const params = (req.validatedQuery ?? {}) as AdminGetEventLogParamsType
  const service = eventLogService(req)
  const { limit: _limit, cursor: _cursor, order: _order, offset: _offset, from, to, ...filter } = await readLogQuery(req, params)
  const end = to?.getTime() ?? Date.now()
  const start = from?.getTime() ?? end - DAY_MS
  const step = histogramStep(Math.max(1, end - start))
  const answer = (state: AdminLogHistogramResponse["state"], buckets: LogHistogramBucket[] = []) =>
    res.json({ buckets, step_ms: step, start: new Date(start).toISOString(), end: new Date(end).toISOString(), state })

  const storage = service.listStorages().find((s) => (params.storage ? s.id === params.storage : s.is_default))
  if (!storage?.readable) return answer("not_configured")
  try {
    const found = await service.histogram({ ...filter, from: new Date(start), to: new Date(end), stepMs: step }, storage.id)
    if (!found) return answer("unsupported")
    return answer("ok", fillBuckets(found, start, end, step))
  } catch (error) {
    const state = unavailableState(error)
    if (!state) throw error
    return answer(state)
  }
}
