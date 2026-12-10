jest.mock(
  "@gorgo/telemetry",
  () => ({ createTelemetryClient: () => ({ track: () => {} }) }),
  { virtual: true }
)

import { asValue } from "@medusajs/framework/awilix"
import { runFeedsWorkflow } from "../run-feeds"
import { feedYandexEvents, feedYandexTranslations } from "../../lib/journal-events"
import { makeContainer, makeFeed, makeProduct } from "./fakes"

const settings = {
  name: "Gorgo Store",
  company: "Gorgo LLC",
  url: "https://store.example.com",
  platform: "Medusa",
  categories: [
    { id: "pcat_shoes", value: "Shoes" },
    { id: "pcat_boots", parentId: "pcat_shoes", value: "Boots" },
    { id: "pcat_hats", value: "Hats" },
  ],
}

/** The container with the journal in it, as `@gorgo/medusa-event-log` registers it. */
function journaled(deps: ReturnType<typeof makeContainer>) {
  const emit = jest.fn((_event: any) => "id")
  deps.container.register({ gorgoEventLog: asValue({ emit, registerCatalog: jest.fn() }) })
  return () => emit.mock.calls.map(([e]) => e)
}

describe("runFeedsWorkflow in the journal", () => {
  it("warns once about the products left out for having no price", async () => {
    const deps = makeContainer({
      feeds: [makeFeed({ id: "feed_shoes", title: "Shoes", file_name: "shoes", settings })],
      products: [
        makeProduct({ id: "prod_sneaker", category_ids: ["pcat_shoes"] }),
        makeProduct({ id: "prod_free", category_ids: ["pcat_hats"], variants: [] }),
      ],
    })
    const events = journaled(deps)

    await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_shoes"] } })

    const warning = events().find((e) => e.name === "feed.offers_without_price")
    expect(warning).toEqual(
      expect.objectContaining({
        level: "warn",
        attributes: expect.objectContaining({ feed_id: "feed_shoes", currency: "RUB", products: 1, product_ids: ["prod_free"] }),
      })
    )
    expect(events().find((e) => e.name === "feed.export.finished")?.attributes).toEqual(
      expect.objectContaining({ offers: 1, products: 2 })
    )
  })

  it("warns when the store has no currency a feed accepts", async () => {
    const deps = makeContainer({
      feeds: [makeFeed({ id: "feed_shoes", title: "Shoes", file_name: "shoes", settings })],
      products: [makeProduct({ id: "prod_sneaker", category_ids: ["pcat_shoes"] })],
      currencies: [{ currency_code: "gbp", is_default: true }],
    })
    const events = journaled(deps)

    await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_shoes"] } })

    expect(events().find((e) => e.name === "feed.currency_unsupported")?.attributes).toEqual(
      expect.objectContaining({ feed_id: "feed_shoes", currencies: ["GBP"] })
    )
  })

  it("writes each generation as a run with its counts, and what a marketplace will reject as warnings", async () => {
    const deps = makeContainer({
      feeds: [makeFeed({ id: "feed_shoes", title: "Shoes", file_name: "shoes", settings })],
      products: [
        makeProduct({ id: "prod_sneaker", category_ids: ["pcat_shoes"] }),
        makeProduct({ id: "prod_boot", category_ids: ["pcat_shoes", "pcat_boots"] }),
      ],
    })
    const events = journaled(deps)

    await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_shoes"] } })

    const written = events()
    expect(written.map((e) => [e.name, e.level])).toEqual([
      ["feed.export.started", "info"],
      ["feed.category_empty", "warn"],
      ["feed.offer_duplicated", "warn"],
      ["feed.export.finished", "warn"],
    ])
    expect(new Set(written.map((e) => e.source))).toEqual(new Set(["plugin:@gorgo/medusa-feed-yandex"]))
    expect(new Set(written.map((e) => e.runId)).size).toBe(1)
    expect(written[0].runId).toMatch(/^run_/)
    expect(written[1].attributes).toEqual(expect.objectContaining({ feed_id: "feed_shoes", category_id: "pcat_hats", category_name: "Hats" }))
    expect(written[2].attributes).toEqual(expect.objectContaining({ product_id: "prod_boot", category_ids: ["pcat_shoes", "pcat_boots"] }))
    expect(written[3]).toEqual(
      expect.objectContaining({
        status: "partial",
        attributes: expect.objectContaining({ feed_id: "feed_shoes", offers: 3, products: 2, categories: 3, problems: 2, bytes: expect.any(Number) }),
      })
    )
  })

  it("closes the run as failed with the error when the file cannot be stored", async () => {
    const deps = makeContainer({ feeds: [makeFeed({ id: "feed_shoes", settings })] })
    deps.fileService.createFiles.mockRejectedValueOnce(new Error("disk full"))
    const events = journaled(deps)

    const { errors } = await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_shoes"] }, throwOnError: false })
    expect(errors.length).toBeGreaterThan(0)

    const finished = events().find((e) => e.name === "feed.export.finished")
    expect(finished).toEqual(expect.objectContaining({ level: "error", status: "failed", attributes: expect.objectContaining({ error: "disk full" }) }))
  })

  it("warns about a requested feed that does not exist", async () => {
    const deps = makeContainer({ feeds: [] })
    const events = journaled(deps)

    await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_gone"] } })

    expect(events()).toEqual([
      expect.objectContaining({ name: "feed.not_found", level: "warn", attributes: { feed_id: "feed_gone" } }),
    ])
  })
})

/** Every key the catalog points at: names and messages of events, attribute labels and value labels. */
function catalogKeys(catalog: Record<string, any>): string[] {
  const keys: string[] = []
  for (const def of Object.values(catalog)) {
    if (def.label) keys.push(def.label)
    if (def.message) keys.push(def.message)
    for (const attr of Object.values<any>(def.attributes ?? {})) {
      if (attr.label) keys.push(attr.label)
      keys.push(...Object.values<string>(attr.values ?? {}))
    }
  }
  return [...new Set([...keys, "feedYandex.eventLog.source"])]
}

function hasText(tree: any, key: string): boolean {
  const parts = key.split(".")
  const leaf = parts.pop()!
  const parent = parts.reduce((node, part) => node?.[part], tree)
  return !!parent && typeof parent[leaf] === "string"
}

describe("the event log's texts", () => {
  it.each(["en", "ru"] as const)("has a %s text for every key of the catalog", (lang) => {
    const missing = catalogKeys(feedYandexEvents).filter((key) => !hasText(feedYandexTranslations[lang], key))
    expect(missing).toEqual([])
  })
})
