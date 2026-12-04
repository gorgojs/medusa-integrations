import type { LogRecord, LogResource } from "../types"
import { FIELD } from "./logsql"
import { encodeLogs, SEVERITY_NUMBER, type OtlpLogRecord, type OtlpValue } from "./otlp"

export const OTLP_SCOPE = { name: "@gorgo/medusa-event-log" }

function toOtlpValue(value: unknown): OtlpValue | undefined {
  if (value === null || value === undefined) return undefined
  if (typeof value === "string" || typeof value === "boolean") return value
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value)
  return JSON.stringify(value)
}

/**
 * Records as OTLP log records: the event's name and id and the `gorgo.*` dimensions as attributes of
 * their own, everything the writer added under `attr.*`. VictoriaLogs stores each as a field.
 */
export function toOtlpRecord(record: LogRecord): OtlpLogRecord {
  const attributes: Record<string, OtlpValue> = { [FIELD.name]: record.name, [FIELD.id]: record.id }
  const own: Record<string, unknown> = {
    [FIELD.source]: record.source,
    [FIELD.instance]: record.instanceId,
    [FIELD.run]: record.runId,
    [FIELD.status]: record.status,
    [FIELD.duration]: record.durationMs,
  }
  for (const [key, value] of Object.entries(own)) {
    const v = toOtlpValue(value)
    if (v !== undefined) attributes[key] = v
  }
  for (const [key, value] of Object.entries(record.attributes)) {
    const v = toOtlpValue(value)
    if (v !== undefined) attributes[FIELD.attr + key] = v
  }
  return {
    timeMs: record.time,
    severityNumber: SEVERITY_NUMBER[record.level] ?? SEVERITY_NUMBER.info,
    severityText: record.level,
    body: record.message,
    attributes,
  }
}

/** One `ExportLogsServiceRequest` in protobuf. */
export function encodeRecords(records: LogRecord[], resource: LogResource): Buffer {
  return encodeLogs({ resource, scope: OTLP_SCOPE, records: records.map(toOtlpRecord) })
}
