import type FeedModuleService from "../modules/feed/service"
import type { FeedDTO } from "../types/feed"

const MINUTE = 60 * 1000
/** The job starts each minute, and a run is saved seconds later: without this it would skip a minute. */
const TOLERANCE = MINUTE / 2

/**
 * A feed is due when it is active and its schedule has passed since the
 * last run, successful or not, so a failing feed is retried on its schedule
 * and not every minute.
 */
export const isFeedDue = (feed: FeedDTO, now: Date): boolean => {
  if (!feed.is_active) {
    return false
  }
  const lastRun = Math.max(
    feed.last_export_at ? new Date(feed.last_export_at).getTime() : 0,
    feed.last_error_at ? new Date(feed.last_error_at).getTime() : 0
  )
  return now.getTime() - lastRun >= feed.schedule * MINUTE - TOLERANCE
}

/** Whether a scheduled run should generate the feed: it is due and a registration serves it. */
export const isScheduledNow = (service: FeedModuleService, feed: FeedDTO, now: Date): boolean =>
  Boolean(service.findFeedRegistration(feed)) && isFeedDue(feed, now)
