/**
 * Just enough of a protobuf reader to check what `encodeLogs` wrote, so the encoder is tested
 * against the wire format and not against itself.
 */
type Field = { field: number; wire: number; value: bigint | Buffer }

function readVarint(buf: Buffer, pos: number): [bigint, number] {
  let result = 0n
  let shift = 0n
  for (;;) {
    const byte = buf[pos++]
    result |= BigInt(byte & 0x7f) << shift
    if (!(byte & 0x80)) return [result, pos]
    shift += 7n
  }
}

export function readFields(buf: Buffer): Field[] {
  const fields: Field[] = []
  let pos = 0
  while (pos < buf.length) {
    const [tag, next] = readVarint(buf, pos)
    pos = next
    const field = Number(tag >> 3n)
    const wire = Number(tag & 7n)
    if (wire === 0) {
      const [value, after] = readVarint(buf, pos)
      fields.push({ field, wire, value })
      pos = after
    } else if (wire === 1) {
      fields.push({ field, wire, value: buf.subarray(pos, pos + 8) })
      pos += 8
    } else if (wire === 2) {
      const [len, after] = readVarint(buf, pos)
      fields.push({ field, wire, value: buf.subarray(after, after + Number(len)) })
      pos = after + Number(len)
    } else {
      throw new Error(`unexpected wire type ${wire}`)
    }
  }
  return fields
}

const sub = (fields: Field[], n: number) => fields.filter((f) => f.field === n).map((f) => f.value as Buffer)
const one = (fields: Field[], n: number) => fields.find((f) => f.field === n)?.value

function anyValue(buf: Buffer): unknown {
  const [f] = readFields(buf)
  if (f.field === 1) return (f.value as Buffer).toString("utf8")
  if (f.field === 2) return f.value === 1n
  if (f.field === 3) return Number(BigInt.asIntN(64, f.value as bigint))
  if (f.field === 4) return (f.value as Buffer).readDoubleLE()
  throw new Error(`unexpected AnyValue field ${f.field}`)
}

function attributes(bufs: Buffer[]): Record<string, unknown> {
  return Object.fromEntries(
    bufs.map((kv) => {
      const fields = readFields(kv)
      return [(one(fields, 1) as Buffer).toString("utf8"), anyValue(one(fields, 2) as Buffer)]
    }),
  )
}

export function decodeLogs(buf: Buffer) {
  const [resourceLogs] = sub(readFields(buf), 1).map(readFields)
  const resource = attributes(sub(readFields(one(resourceLogs, 1) as Buffer), 1))
  const [scopeLogs] = sub(resourceLogs, 2).map(readFields)
  const scope = readFields(one(scopeLogs, 1) as Buffer)
  const records = sub(scopeLogs, 2).map((raw) => {
    const r = readFields(raw)
    return {
      timeUnixNano: (one(r, 1) as Buffer).readBigUInt64LE(),
      severityNumber: Number(one(r, 2)),
      severityText: (one(r, 3) as Buffer).toString("utf8"),
      body: anyValue(one(r, 5) as Buffer),
      attributes: attributes(sub(r, 6)),
    }
  })
  return { resource, scope: { name: (one(scope, 1) as Buffer).toString("utf8") }, records }
}
