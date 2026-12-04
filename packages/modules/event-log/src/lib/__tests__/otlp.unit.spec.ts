import { describe, expect, it } from "@jest/globals"
import { encodeLogs } from "../otlp"
import { decodeLogs } from "./decode"

describe("encodeLogs", () => {
  it("writes resource, scope and records that a protobuf reader reads back", () => {
    const buf = encodeLogs({
      resource: { "service.name": "medusa", "gorgo.environment.id": "env_1" },
      scope: { name: "@gorgo/medusa-event-log" },
      records: [
        {
          timeMs: 1_700_000_000_123,
          severityNumber: 13,
          severityText: "warn",
          body: "Каталог загружен",
          attributes: { "event.name": "exchange.catalog.imported", "attr.created": 12, "attr.ok": true, "attr.ratio": 0.5, "attr.neg": -3 },
        },
      ],
    })

    const decoded = decodeLogs(buf)
    expect(decoded.resource).toEqual({ "service.name": "medusa", "gorgo.environment.id": "env_1" })
    expect(decoded.scope.name).toBe("@gorgo/medusa-event-log")
    expect(decoded.records).toEqual([
      {
        timeUnixNano: 1_700_000_000_123_000_000n,
        severityNumber: 13,
        severityText: "warn",
        body: "Каталог загружен",
        attributes: { "event.name": "exchange.catalog.imported", "attr.created": 12, "attr.ok": true, "attr.ratio": 0.5, "attr.neg": -3 },
      },
    ])
  })
})
