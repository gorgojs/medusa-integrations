/**
 * OTLP `ExportLogsServiceRequest` in protobuf, written by hand. VictoriaLogs takes OTLP only as
 * protobuf, and the official exporter would pull in the whole OpenTelemetry SDK for the dozen
 * fields used here. Field numbers are from `opentelemetry/proto/logs/v1/logs.proto` and
 * `common/v1/common.proto`.
 */

export type OtlpValue = string | number | boolean

export type OtlpLogRecord = {
  timeMs: number
  severityNumber: number
  severityText: string
  body: string
  attributes: Record<string, OtlpValue>
}

export type OtlpBatch = {
  resource: Record<string, OtlpValue>
  scope: { name: string; version?: string }
  records: OtlpLogRecord[]
}

/** OpenTelemetry severity numbers for the levels the journal stores. */
export const SEVERITY_NUMBER = { debug: 5, info: 9, warn: 13, error: 17 } as const

const VARINT = 0
const FIXED64 = 1
const LENGTH_DELIMITED = 2

class Writer {
  private chunks: Buffer[] = []

  private tag(field: number, wire: number) {
    this.varint(BigInt((field << 3) | wire))
  }

  varint(value: bigint) {
    const bytes: number[] = []
    let v = BigInt.asUintN(64, value)
    while (v >= 0x80n) {
      bytes.push(Number(v & 0x7fn) | 0x80)
      v >>= 7n
    }
    bytes.push(Number(v))
    this.chunks.push(Buffer.from(bytes))
  }

  uint(field: number, value: bigint | number) {
    this.tag(field, VARINT)
    this.varint(BigInt(value))
  }

  fixed64(field: number, value: bigint) {
    this.tag(field, FIXED64)
    const buf = Buffer.alloc(8)
    buf.writeBigUInt64LE(BigInt.asUintN(64, value))
    this.chunks.push(buf)
  }

  double(field: number, value: number) {
    this.tag(field, FIXED64)
    const buf = Buffer.alloc(8)
    buf.writeDoubleLE(value)
    this.chunks.push(buf)
  }

  bytes(field: number, value: Buffer) {
    this.tag(field, LENGTH_DELIMITED)
    this.varint(BigInt(value.length))
    this.chunks.push(value)
  }

  string(field: number, value: string) {
    this.bytes(field, Buffer.from(value, "utf8"))
  }

  message(field: number, write: (w: Writer) => void) {
    const inner = new Writer()
    write(inner)
    this.bytes(field, inner.finish())
  }

  finish(): Buffer {
    return Buffer.concat(this.chunks)
  }
}

function writeAnyValue(w: Writer, value: OtlpValue) {
  if (typeof value === "string") w.string(1, value)
  else if (typeof value === "boolean") w.uint(2, value ? 1 : 0)
  else if (Number.isSafeInteger(value)) w.uint(3, BigInt(value))
  else w.double(4, value)
}

function writeAttributes(w: Writer, field: number, attributes: Record<string, OtlpValue>) {
  for (const [key, value] of Object.entries(attributes)) {
    w.message(field, (kv) => {
      kv.string(1, key)
      kv.message(2, (any) => writeAnyValue(any, value))
    })
  }
}

export function encodeLogs(batch: OtlpBatch): Buffer {
  const w = new Writer()
  w.message(1, (resourceLogs) => {
    resourceLogs.message(1, (resource) => writeAttributes(resource, 1, batch.resource))
    resourceLogs.message(2, (scopeLogs) => {
      scopeLogs.message(1, (scope) => {
        scope.string(1, batch.scope.name)
        if (batch.scope.version) scope.string(2, batch.scope.version)
      })
      for (const record of batch.records) {
        scopeLogs.message(2, (r) => {
          const nanos = BigInt(Math.round(record.timeMs)) * 1_000_000n
          r.fixed64(1, nanos)
          r.uint(2, record.severityNumber)
          r.string(3, record.severityText)
          r.message(5, (body) => body.string(1, record.body))
          writeAttributes(r, 6, record.attributes)
          r.fixed64(11, nanos)
        })
      }
    })
  })
  return w.finish()
}
