import { describe, expect, it } from "@jest/globals"
import { buildCountQuery, buildFilter, buildHistogramQuery, buildPageQuery, quoteLogsQL, rowToEvent } from "../logsql"

describe("buildCountQuery", () => {
  it("counts with the filters of a page, without its cursor or sort", () => {
    expect(buildCountQuery({ source: ["integration:1c"] })).toBe(
      `"gorgo.source":="integration:1c" "gorgo.event_id":* | stats count() as total`
    )
  })
})

describe("buildHistogramQuery", () => {
  it("counts per level in slices of whole seconds", () => {
    const from = new Date(0)
    expect(buildHistogramQuery({ source: ["app"], from, to: from, stepMs: 3_600_000 })).toBe(
      `"gorgo.source":="app" "gorgo.event_id":* | stats by (_time:3600s, "severity_text") count() as n`
    )
  })
})

describe("buildFilter", () => {
  it("searches the event name for the text as typed, not as a regular expression", () => {
    expect(buildFilter({ text: "a.b(c" })).toContain(`"event.name":~"(?i)a\\\\.b\\\\(c"`)
  })

  it("quotes values, so a value cannot add a pipe or a filter", () => {
    expect(buildFilter({ source: ['integration:1c" | delete'] })).toBe(
      `"gorgo.source":="integration:1c\\" | delete" "gorgo.event_id":*`
    )
  })

  it("combines sources, events, levels, run, finished and text", () => {
    expect(
      buildFilter({
        source: ["integration:1c"],
        event: ["exchange.started", "exchange.finished"],
        level: ["warn", "error"],
        runId: "run_1",
        finished: true,
        text: " SKU ",
      })
    ).toBe(
      `"gorgo.source":="integration:1c" "event.name":in("exchange.started", "exchange.finished") "severity_text":in("warn", "error") "gorgo.run_id":="run_1" "gorgo.status":* (_msg:i("SKU") or "event.name":~"(?i)SKU" or "gorgo.event_id":="SKU" or "gorgo.run_id":="SKU") "gorgo.event_id":*`
    )
  })

  it("filters one instance, or the events written without one", () => {
    expect(buildFilter({ instance: "eu" })).toBe(`"gorgo.instance_id":="eu" "gorgo.event_id":*`)
    expect(buildFilter({ instance: "" })).toBe(`"gorgo.instance_id":"" "gorgo.event_id":*`)
  })

  it("writes facet comparisons from numbers only", () => {
    expect(
      buildFilter({
        facets: [
          { key: "problems", op: ">", value: 0 },
          { key: "created", op: "<=", value: 12.5 },
          { key: "skipped", op: ">=", value: Number.NaN },
          { key: "failed", op: "<", value: "1 | delete" },
          { key: "type", op: "in", value: ["sale", "catalog"] },
          { key: "reason", op: "=", value: "interrupted" },
        ],
      })
    ).toBe(
      `"attr.problems":>0 "attr.created":<=12.5 "attr.type":in("sale", "catalog") "attr.reason":="interrupted" "gorgo.event_id":*`
    )
  })

  it("finds a whole value in a list and joins any-of filters with or", () => {
    expect(
      buildFilter({
        facets: [{ key: "order_ids", op: "has", value: "order_1" }],
        anyFacets: [
          { key: "order_id", op: "=", value: "order_1" },
          { key: "payment_session_id", op: "in", value: ["payses_1", "payses_2"] },
        ],
      })
    ).toBe(
      `"attr.order_ids":"order_1" ("attr.order_id":="order_1" or "attr.payment_session_id":in("payses_1", "payses_2")) "gorgo.event_id":*`
    )
  })

  it("matches nothing when no any-of filter is usable", () => {
    expect(buildFilter({ anyFacets: [{ key: "order_id", op: "in", value: [] }] })).toBe(
      `"gorgo.event_id":="" "gorgo.event_id":*`
    )
  })

  it("continues from a ULID cursor and ignores anything else", () => {
    expect(buildFilter({ cursor: "01JBX0000000000000000000ZZ" })).toBe(
      `"gorgo.event_id":string_range("00000000000000000000000000", "01JBX0000000000000000000ZZ") "gorgo.event_id":*`
    )
    expect(buildFilter({ cursor: '") | delete' })).toBe(`"gorgo.event_id":*`)
  })

  it("drops control characters from values", () => {
    expect(quoteLogsQL("a\nb\u0000c")).toBe('"abc"')
  })
})

describe("buildPageQuery", () => {
  it("sorts by time and id and asks for one row more than the page", () => {
    expect(buildPageQuery({ limit: 20 })).toBe(`"gorgo.event_id":* | sort by (_time desc, "gorgo.event_id" desc) limit 21`)
  })

  it("sorts by a column, the level by severity, ties newest first, and skips by offset", () => {
    expect(buildPageQuery({ limit: 20, order: { field: "level", desc: true }, offset: 40 })).toBe(
      `"gorgo.event_id":* | sort by ("severity_number" desc, _time desc, "gorgo.event_id" desc) offset 40 limit 21`
    )
    expect(buildPageQuery({ limit: 20, order: { field: "time", desc: false } })).toBe(
      `"gorgo.event_id":* | sort by (_time, "gorgo.event_id") limit 21`
    )
  })

  it("ignores the cursor of a sorted page", () => {
    const cursor = "01JC0000000000000000000000"
    expect(buildPageQuery({ limit: 20, cursor, order: { field: "source", desc: false } })).toBe(
      `"gorgo.event_id":* | sort by ("gorgo.source", _time desc, "gorgo.event_id" desc) limit 21`
    )
  })
})

describe("rowToEvent", () => {
  it("splits fields and attributes and types what was written", () => {
    expect(
      rowToEvent({
        _time: "2026-10-30T10:00:00Z",
        _msg: "Catalog imported",
        _stream: "{}",
        severity_text: "info",
        "event.name": "exchange.catalog.imported",
        "gorgo.event_id": "01JBX0000000000000000000ZZ",
        "gorgo.source": "integration:1c",
        "gorgo.run_id": "run_1",
        "gorgo.duration_ms": "1500",
        "attr.created": "12",
        "attr.full_catalog": "true",
        "attr.skus": '["A","B"]',
        "attr.file": "import.xml",
      })
    ).toEqual({
      id: "01JBX0000000000000000000ZZ",
      time: "2026-10-30T10:00:00Z",
      level: "info",
      event: "exchange.catalog.imported",
      message: "Catalog imported",
      source: "integration:1c",
      instance_id: null,
      run_id: "run_1",
      status: null,
      duration_ms: 1500,
      attributes: { created: 12, full_catalog: true, skus: ["A", "B"], file: "import.xml" },
    })
  })
})
