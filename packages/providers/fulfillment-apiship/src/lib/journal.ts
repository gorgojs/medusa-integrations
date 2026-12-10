import axios from "axios"
import { getEventLogger, packageInfo, type EventLogger } from "@gorgo/medusa-integration"
import { ProviderKeys } from "../types"
import {
  apishipEvents,
  apishipTranslations,
  type ApishipEvents,
} from "../providers/fulfillment-apiship/journal-events"

/** The package's name and version, for the journal. */
const PACKAGE = packageInfo(__dirname)

export type ApishipLog = EventLogger<ApishipEvents>

/**
 * stdout and the integration's journal, under `integration:apiship`. Takes a container with
 * `resolve` (a workflow step, a job) or the cradle Medusa hands the fulfillment provider.
 */
export function apishipLog(container: Parameters<typeof getEventLogger>[0], instanceId?: string | null): ApishipLog {
  return getEventLogger(container, {
    integration: ProviderKeys.APISHIP,
    instanceId: instanceId ?? null,
    events: apishipEvents,
    translations: apishipTranslations,
    package: PACKAGE,
    prefix: "[ApiShip]",
  })
}

/**
 * What ApiShip said about a failed request: the HTTP status, its error `code` and description.
 * Only the response body's own fields are read, never the request config, which holds the token.
 */
export function apishipErrorDetails(error: unknown): { http_status?: string; error_code?: string; error: string } {
  // `fetchShipmentDocuments` and `getShipmentDocuments` wrap the last API error as `cause`.
  let source: unknown = error
  for (let depth = 0; depth < 3 && !axios.isAxiosError(source) && (source as any)?.cause; depth++) {
    source = (source as any).cause
  }
  if (axios.isAxiosError(source)) {
    const data = (source.response?.data ?? {}) as Record<string, any>
    const text = [data.message, data.description].filter(Boolean).join(". ")
    return {
      http_status: source.response?.status !== undefined ? String(source.response.status) : undefined,
      error_code: data.code !== undefined && data.code !== null ? String(data.code) : undefined,
      error: text || source.message,
    }
  }
  return { error: (error as any)?.message ?? String(error) }
}

/**
 * Writes a failed ApiShip request to the journal: `error` when the failure goes back to Medusa,
 * `warn` when it is retried later.
 */
export function logApishipRequestFailed(
  log: ApishipLog,
  operation: string,
  error: unknown,
  ids: { vendor_order_id?: string | number; order_id?: string } = {},
  level: "error" | "warn" = "error"
): void {
  const details = apishipErrorDetails(error)
  const code = [details.http_status, details.error_code].filter(Boolean).join(" ")
  void log.event(
    "request.failed",
    {
      operation,
      vendor_order_id: ids.vendor_order_id !== undefined ? String(ids.vendor_order_id) : undefined,
      order_id: ids.order_id,
      ...details,
    },
    { level, message: `ApiShip ${operation} failed${code ? ` (${code})` : ""}: ${details.error}` }
  )
}

/**
 * Runs an ApiShip call from a workflow step; a failure is written to the journal and thrown on.
 */
export async function withApishipJournal<T>(
  container: Parameters<typeof getEventLogger>[0],
  operation: string,
  call: () => Promise<T>
): Promise<T> {
  try {
    return await call()
  } catch (error) {
    logApishipRequestFailed(apishipLog(container), operation, error)
    throw error
  }
}
