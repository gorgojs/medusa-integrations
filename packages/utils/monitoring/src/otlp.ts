import { hostname } from "node:os"
import type { LogEntry } from "./types"

const MAX_TEXT_LENGTH = 32 * 1024

export type Queued = { entry: LogEntry; timeMs: number }

// --- Entries to OTLP records ---

type Value = string | number | boolean

const SEVERITY: Record<string, number> = { silly: 1, debug: 5, verbose: 5, http: 9, info: 9, warn: 13, error: 17 }

/** The logger gives the stack as parsed frames for `error()` and as text for the rest. */
function stackText(stack: unknown): string | undefined {
  if (typeof stack === "string") return stack
  if (!Array.isArray(stack) || !stack.length) return undefined
  return stack
    .map((frame) => {
      const name = frame.functionName ?? frame.getFunctionName?.() ?? "<anonymous>"
      const file = frame.fileName ?? frame.getFileName?.() ?? "<unknown>"
      return `    at ${name} (${file}:${frame.lineNumber ?? 0}:${frame.columnNumber ?? 0})`
    })
    .join("\n")
}

function toText(value: unknown): string {
  if (typeof value === "string") return value
  if (value instanceof Error) return value.message
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

const cut = (text: string) => (text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH)}…` : text)

function attributesOf(entry: LogEntry): Record<string, Value> {
  const { level: _level, message: _message, stack, ...rest } = entry
  const attributes: Record<string, Value> = {}
  for (const [name, value] of Object.entries({ ...rest, stack: stackText(stack) })) {
    if (value === undefined || value === null) continue
    attributes[name] = typeof value === "number" || typeof value === "boolean" ? value : cut(toText(value))
  }
  return attributes
}

function bodyOf(entry: LogEntry): string {
  if (entry.source === "http") return `${entry.method} ${entry.path} ${entry.status}`
  return cut(toText(entry.message ?? ""))
}

// --- OTLP protobuf, the few fields used here ---
// Field numbers: opentelemetry/proto/logs/v1/logs.proto and common/v1/common.proto

function varint(value: number): Buffer {
  const bytes: number[] = []
  let rest = value
  while (rest >= 0x80) {
    bytes.push((rest % 0x80) | 0x80)
    rest = Math.floor(rest / 0x80)
  }
  bytes.push(rest)
  return Buffer.from(bytes)
}

const uint = (field: number, value: number) => Buffer.concat([varint(field << 3), varint(value)])

const bytes = (field: number, value: Buffer) => Buffer.concat([varint((field << 3) | 2), varint(value.length), value])

const text = (field: number, value: string) => bytes(field, Buffer.from(value, "utf8"))

function fixed64(field: number, write: (buffer: Buffer) => void): Buffer {
  const buffer = Buffer.alloc(8)
  write(buffer)
  return Buffer.concat([varint((field << 3) | 1), buffer])
}

function anyValue(value: Value): Buffer {
  if (typeof value === "string") return text(1, value)
  if (typeof value === "boolean") return uint(2, value ? 1 : 0)
  if (Number.isSafeInteger(value) && value >= 0) return uint(3, value)
  return fixed64(4, (buffer) => buffer.writeDoubleLE(value))
}

const attributes = (field: number, values: Record<string, Value>) =>
  Object.entries(values).map(([name, value]) => bytes(field, Buffer.concat([text(1, name), bytes(2, anyValue(value))])))

export function encodeBatch(batch: Queued[]): Buffer {
  const resource = Buffer.concat(
    attributes(1, {
      "gorgo.source": "app:backend",
      "host.name": hostname(),
      "process.pid": process.pid,
      "medusa.worker_mode": process.env.MEDUSA_WORKER_MODE || "shared",
    })
  )
  const records = batch.map(({ entry, timeMs }) => {
    const nanos = (buffer: Buffer) => buffer.writeBigUInt64LE(BigInt(timeMs) * 1_000_000n)
    return bytes(
      2,
      Buffer.concat([
        fixed64(1, nanos),
        uint(2, SEVERITY[entry.level] ?? 9),
        text(3, entry.level),
        bytes(5, text(1, bodyOf(entry))),
        ...attributes(6, attributesOf(entry)),
        fixed64(11, nanos),
      ])
    )
  })
  const scope = bytes(1, text(1, "@gorgo/medusa-monitoring"))
  return bytes(1, Buffer.concat([bytes(1, resource), bytes(2, Buffer.concat([scope, ...records]))]))
}
