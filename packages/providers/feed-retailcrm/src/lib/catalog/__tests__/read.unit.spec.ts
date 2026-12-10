import {
  PRICE_CHUNK_SIZE,
  readAvailability,
  readCategories,
  readPrices,
  readProductPage,
} from "../read"

const query = (handler: (config: Record<string, any>) => any[]) => ({
  graph: jest.fn(async (config: Record<string, any>) => ({ data: handler(config) })),
})

describe("readCategories", () => {
  it("reads every page of categories and maps them to ICML", async () => {
    const all = Array.from({ length: 1001 }, (_, i) => ({
      id: `pcat_${String(i).padStart(4, "0")}`,
      name: `Category ${i}`,
      parent_category_id: i ? "pcat_0000" : null,
    }))
    const q = query(({ pagination }) => all.slice(pagination.skip, pagination.skip + pagination.take))

    const categories = await readCategories(q)

    expect(categories).toHaveLength(1001)
    expect(categories[0]).toEqual({ id: "pcat_0000", parentId: null, name: "Category 0" })
    expect(categories[1]).toEqual({ id: "pcat_0001", parentId: "pcat_0000", name: "Category 1" })
    expect(q.graph.mock.calls.map(([c]) => c.pagination)).toEqual([
      { skip: 0, take: 1000, order: { id: "ASC" } },
      { skip: 1000, take: 1000, order: { id: "ASC" } },
    ])
  })
})

describe("readProductPage", () => {
  it("keeps the link order, drops missing products and sorts images and variants by rank", async () => {
    const q = query(({ entity }) => {
      if (entity === "product_sales_channel") {
        return [{ product_id: "prod_a" }, { product_id: "prod_gone" }, { product_id: "prod_b" }]
      }
      return [
        { id: "prod_b", title: "B", variants: null, images: null },
        {
          id: "prod_a",
          title: "A",
          images: [{ url: "https://x/2.png", rank: 2 }, { url: "https://x/1.png", rank: 1 }],
          variants: [
            { id: "v2", variant_rank: 1 },
            { id: "v1", variant_rank: 0 },
            { id: "v3", variant_rank: null },
          ],
        },
      ]
    })

    const page = await readProductPage(q, { salesChannelId: "sc_1", skip: 200, take: 3 })

    expect(page.count).toBe(3)
    expect(page.products.map((p) => p.id)).toEqual(["prod_a", "prod_b"])
    expect(page.products[0].images!.map((i) => i.url)).toEqual(["https://x/1.png", "https://x/2.png"])
    expect(page.products[0].variants!.map((v) => v.id)).toEqual(["v1", "v3", "v2"])
    expect(page.products[1].variants).toEqual([])
    expect(q.graph.mock.calls[0][0]).toMatchObject({
      entity: "product_sales_channel",
      filters: { sales_channel_id: "sc_1" },
      pagination: { skip: 200, take: 3, order: { product_id: "ASC" } },
    })
    expect(q.graph.mock.calls[1][0]).toMatchObject({
      entity: "product",
      filters: { id: ["prod_a", "prod_gone", "prod_b"] },
    })
  })

  it("does not query products for an empty page", async () => {
    const q = query(() => [])
    expect(await readProductPage(q, { salesChannelId: "sc_1", skip: 0 })).toEqual({ products: [], count: 0 })
    expect(q.graph).toHaveBeenCalledTimes(1)
  })
})

describe("readPrices", () => {
  it("prices variants in chunks of 1000 in the given currency", async () => {
    const ids = Array.from({ length: 2500 }, (_, i) => `v${i}`)
    const q = query(({ filters }) =>
      filters.id.map((id: string) => ({ id, calculated_price: { calculated_amount: 10 } }))
    )

    const prices = await readPrices(q, ids, "rub")

    expect(prices.size).toBe(2500)
    expect(q.graph.mock.calls.map(([c]) => c.filters.id.length)).toEqual([PRICE_CHUNK_SIZE, PRICE_CHUNK_SIZE, 500])
    expect(q.graph.mock.calls[0][0]).toMatchObject({
      entity: "variant",
      fields: ["id", "calculated_price.calculated_amount"],
      context: { calculated_price: expect.objectContaining({ currency_code: "rub" }) },
    })
  })

  it("leaves out variants without a price and reads numeric strings", async () => {
    const q = query(() => [
      { id: "v1", calculated_price: null },
      { id: "v2", calculated_price: { calculated_amount: null } },
      { id: "v3", calculated_price: { calculated_amount: "12.5" } },
      { id: "v4", calculated_price: { calculated_amount: "abc" } },
    ])
    const prices = await readPrices(q, ["v1", "v2", "v3", "v4"], "rub")
    expect([...prices]).toEqual([["v3", 12.5]])
  })

  it("does not query for no variants", async () => {
    const q = query(() => [])
    expect((await readPrices(q, [], "rub")).size).toBe(0)
    expect(q.graph).not.toHaveBeenCalled()
  })
})

describe("readAvailability", () => {
  it("counts stock in the sales channel's locations only", async () => {
    const q = query(({ entity }) => {
      if (entity === "product_variant_inventory_items") {
        return [
          {
            variant_id: "v1",
            required_quantity: 2,
            inventory: {
              location_levels: [
                { location_id: "sloc_in", available_quantity: 9 },
                { location_id: "sloc_out", available_quantity: 100 },
              ],
            },
          },
        ]
      }
      return [{ stock_location_id: "sloc_in" }]
    })

    const availability = await readAvailability(q, ["v1", "v2"], "sc_1")

    expect(availability.get("v1")).toBe(4)
    expect(availability.get("v2")).toBeNull()
  })

  it("does not query for no variants", async () => {
    const q = query(() => [])
    expect((await readAvailability(q, [], "sc_1")).size).toBe(0)
    expect(q.graph).not.toHaveBeenCalled()
  })
})
