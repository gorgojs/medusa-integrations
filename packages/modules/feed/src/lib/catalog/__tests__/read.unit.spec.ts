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
  it("reads every page of categories and keeps their parents", async () => {
    const all = Array.from({ length: 1001 }, (_, i) => ({
      id: `pcat_${String(i).padStart(4, "0")}`,
      name: `Category ${i}`,
      parent_category_id: i ? "pcat_0000" : null,
    }))
    const q = query(({ pagination }) => all.slice(pagination.skip, pagination.skip + pagination.take))

    const categories = await readCategories(q)

    expect(categories).toHaveLength(1001)
    expect(categories[0]).toEqual({ id: "pcat_0000", parent_category_id: null, name: "Category 0" })
    expect(categories[1]).toEqual({ id: "pcat_0001", parent_category_id: "pcat_0000", name: "Category 1" })
    expect(q.graph.mock.calls.map(([c]) => c.pagination)).toEqual([
      { skip: 0, take: 1000, order: { id: "ASC" } },
      { skip: 1000, take: 1000, order: { id: "ASC" } },
    ])
  })
})

describe("readProductPage", () => {
  const products = (rows: Record<string, unknown>[]) =>
    query(({ entity }) =>
      entity === "product_sales_channel"
        ? rows.map((row) => ({ product_id: row.id }))
        : rows
    )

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

    const page = await readProductPage(q, {
      selection: { sales_channel_id: "sc_1" },
      after: "prod_0",
      take: 3,
    })

    expect(page.last).toBe("prod_b")
    expect(page.products.map((p) => p.id)).toEqual(["prod_a", "prod_b"])
    expect(page.products[0].images!.map((i) => i.url)).toEqual(["https://x/1.png", "https://x/2.png"])
    expect(page.products[0].variants!.map((v) => v.id)).toEqual(["v1", "v3", "v2"])
    expect(page.products[1].variants).toEqual([])
    expect(q.graph.mock.calls[0][0]).toMatchObject({
      entity: "product_sales_channel",
      filters: { sales_channel_id: "sc_1", product_id: { $gt: "prod_0" } },
      pagination: { skip: 0, take: 3, order: { product_id: "ASC" } },
    })
    expect(q.graph.mock.calls[1][0]).toMatchObject({
      entity: "product",
      filters: { id: ["prod_a", "prod_gone", "prod_b"] },
    })
  })

  it.each([
    ["the channel's links", { sales_channel_id: "sc_1" }],
    ["the products", {}],
  ])("reads %s by pages", async (_name, selection) => {
    const all = Array.from({ length: 5 }, (_, i) => ({ id: `prod_${i}`, product_id: `prod_${i}` }))
    // Query returns every link when `take` comes without `skip`.
    const q = query(({ filters, pagination }) => {
      if (!pagination) {
        return all.filter(({ id }) => filters.id.includes(id))
      }
      const after = (filters.product_id ?? filters.id)?.$gt ?? ""
      const rest = all.filter(({ id }) => id > after)
      return pagination.skip === undefined
        ? rest
        : rest.slice(pagination.skip, pagination.skip + pagination.take)
    })

    const pages: string[][] = []
    for (let after: string | null = null; ; ) {
      const page = await readProductPage(q, { selection, after, take: 2 })
      if (!page.last) {
        break
      }
      pages.push(page.products.map(({ id }) => id))
      after = page.last
    }

    expect(pages).toEqual([["prod_0", "prod_1"], ["prod_2", "prod_3"], ["prod_4"]])
  })

  it("starts from the first product without a cursor", async () => {
    const q = products([{ id: "prod_a" }])
    await readProductPage(q, { selection: { sales_channel_id: "sc_1" }, after: null })
    expect(q.graph.mock.calls[0][0].filters).toEqual({ sales_channel_id: "sc_1" })
  })

  it("ends on an empty page and does not query its products", async () => {
    const q = query(() => [])
    expect(
      await readProductPage(q, { selection: { sales_channel_id: "sc_1" }, after: null })
    ).toEqual({ products: [], last: null })
    expect(q.graph).toHaveBeenCalledTimes(1)
  })

  it("goes on after a page whose products are all filtered out", async () => {
    const q = products([{ id: "prod_a", status: "draft" }])
    expect(
      await readProductPage(q, {
        selection: { sales_channel_id: "sc_1", status: ["published"] },
        after: null,
      })
    ).toEqual({ products: [], last: "prod_a" })
  })

  it("filters the channel's products by status and category", async () => {
    const q = products([
      { id: "prod_a", status: "published", categories: [{ id: "pcat_1" }, { id: "pcat_2" }] },
      { id: "prod_b", status: "published", categories: [{ id: "pcat_3" }] },
      { id: "prod_c", status: "draft", categories: [{ id: "pcat_1" }] },
      { id: "prod_d", status: "published", categories: null },
    ])
    const page = await readProductPage(q, {
      selection: {
        sales_channel_id: "sc_1",
        status: ["published"],
        category_ids: ["pcat_1", "pcat_2"],
      },
      after: null,
    })
    expect(page.products.map((p) => p.id)).toEqual(["prod_a"])
    expect(page.last).toBe("prod_d")
  })

  it("pages the products themselves without a sales channel, each one once", async () => {
    const q = query(({ fields }) =>
      fields.length === 1
        ? [{ id: "prod_a" }, { id: "prod_a" }, { id: "prod_b" }]
        : ["prod_a", "prod_b"].map((id) => ({
            id,
            status: "published",
            categories: [{ id: "pcat_1" }, { id: "pcat_2" }],
          }))
    )
    const page = await readProductPage(q, {
      selection: { category_ids: ["pcat_1", "pcat_2"], status: ["published"] },
      after: "prod_0",
      take: 3,
    })
    expect(page.products.map((p) => p.id)).toEqual(["prod_a", "prod_b"])
    expect(q.graph.mock.calls[0][0]).toEqual({
      entity: "product",
      fields: ["id"],
      filters: {
        id: { $gt: "prod_0" },
        status: ["published"],
        categories: { id: ["pcat_1", "pcat_2"] },
      },
      pagination: { skip: 0, take: 3, order: { id: "ASC" } },
    })
  })

  it("reads the fields the format asks for on top of the base set", async () => {
    const q = products([{ id: "prod_a" }])
    await readProductPage(q, {
      selection: { sales_channel_id: "sc_1", product_fields: ["brand.name", "title"] },
      after: null,
    })
    const { fields } = q.graph.mock.calls[1][0]
    expect(fields).toEqual(
      expect.arrayContaining(["brand.name", "metadata", "type.value", "collection.title"])
    )
    expect(fields.filter((field: string) => field === "title")).toHaveLength(1)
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
