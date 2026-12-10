import type { RetailcrmFeed } from "../types"
import { fileExtension } from "./constants"

export const getScheduleLabel = (
  minutes: number | undefined,
  t: (key: string) => string
) => {
  if (minutes === undefined || minutes < 0) {
    return "-"
  }
  const hours = Math.floor(minutes / 60)
  if (hours === 0) {
    return `${minutes} ${t("feedRetailcrm.dateTime.minutes")}`
  }
  if (hours < 24) {
    return `${hours} ${t("feedRetailcrm.dateTime.hours")}`
  }
  return `${Math.floor(hours / 24)} ${t("feedRetailcrm.dateTime.days")}`
}

/** The address of the backend that serves the public feed link. */
const backendOrigin = (): string => {
  const configured = typeof __BACKEND_URL__ === "string" ? __BACKEND_URL__ : ""
  const origin = /^https?:\/\//.test(configured)
    ? configured
    : window.location.origin
  return origin.replace(/\/+$/, "")
}

/** The public link of a feed's file, or `null` before the first generation. */
export const getFeedUrl = (
  feed: Pick<RetailcrmFeed, "id" | "file_name" | "file_key">
): string | null =>
  feed.file_key
    ? `${backendOrigin()}/retailcrm-feeds/${feed.id}/${feed.file_name}${fileExtension}`
    : null

export const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)
