import { describe, expect, it } from "@jest/globals"
import { catalogFacets, defineEvents, type EventAttributeDef, type EventAttributes } from "../catalog"

describe("defineEvents", () => {
  it("returns the catalog as declared", () => {
    const catalog = {
      "exchange.catalog.imported": {
        label: "onec.events.catalogImported.label",
        message: "onec.events.catalogImported.message",
        attributes: { created: { type: "count", facet: true }, full_catalog: { type: "boolean" } },
      },
    } as const
    expect(defineEvents(catalog)).toBe(catalog)
  })

  it.each([
    ["Exchange.Started", {}],
    ["started", {}],
    ["exchange.started", { attributes: { fileName: { type: "code" } } }],
    ["exchange.started", { attributes: { error: { type: "text", facet: true } } }],
    ["exchange.started", { attributes: { order_id: { type: "entity" } } }],
    ["exchange.started", { attributes: { created: { type: "count", values: { "1": "one" } } } }],
  ])("rejects %s %j", (name, def) => {
    expect(() => defineEvents({ [name]: def } as any)).toThrow()
  })

  it("rejects one facet key declared with two types", () => {
    expect(() =>
      defineEvents({
        "a.done": { attributes: { count: { type: "count", facet: true } } },
        "b.done": { attributes: { count: { type: "code", facet: true } } },
      }),
    ).toThrow(/Facet "count"/)
  })
})

describe("catalogFacets", () => {
  it("lists facet keys with their types, skipping attributes that are only shown", () => {
    expect(
      catalogFacets({
        "a.done": { attributes: { problems: { type: "count", facet: true }, error: { type: "text" } } },
        "b.done": { attributes: { reason: { type: "code", facet: true }, problems: { type: "count", facet: true } } },
      }),
    ).toEqual({ problems: "count", reason: "code" })
  })
})

describe("EventAttributes", () => {
  it("types declared keys and still takes undeclared ones", () => {
    const def = { attributes: { created: { type: "count" }, skus: { type: "list" } } } as const
    const ok: EventAttributes<typeof def> = { created: 1, skus: ["A-1"], extra: { any: true } }
    // @ts-expect-error a count is a number
    const wrong: EventAttributes<typeof def> = { created: "1" }
    const wide: { attributes: Record<string, EventAttributeDef> } = { attributes: { created: { type: "count" } } }
    const loose: EventAttributes<typeof wide> = { created: 1, other: "x" }
    expect([ok, wrong, loose]).toHaveLength(3)
  })
})
