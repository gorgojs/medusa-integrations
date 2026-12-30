import { buildOffers, type BuildOffersContext } from "../offers"
import type { CatalogProduct, CatalogVariant } from "@gorgo/medusa-feed"
import { mockLogger } from "./helpers"

const context = (overrides: Partial<BuildOffersContext> = {}): BuildOffersContext => ({
  prices: new Map(),
  availability: new Map(),
  weightUnit: "g",
  dimensionUnit: "cm",
  logger: mockLogger(),
  ...overrides,
})

const variant = (overrides: Partial<CatalogVariant> = {}): CatalogVariant => ({
  id: "variant_1",
  title: "S / Black",
  sku: null,
  manage_inventory: true,
  options: [],
  ...overrides,
})

const product = (overrides: Partial<CatalogProduct> = {}): CatalogProduct => ({
  id: "prod_1",
  title: "Shirt",
  handle: "shirt",
  status: "published",
  thumbnail: null,
  images: [],
  categories: [],
  options: [],
  variants: [variant()],
  ...overrides,
})

describe("buildOffers", () => {
  it("writes one offer per variant with the variant id and the product id", () => {
    const offers = buildOffers(
      product({
        variants: [variant({ id: "variant_1", title: "S" }), variant({ id: "variant_2", title: "M" })],
      }),
      context()
    )
    expect(offers.map((o) => [o.id, o.productId])).toEqual([
      ["variant_1", "prod_1"],
      ["variant_2", "prod_1"],
    ])
  })

  it("names an offer after the product and the variant when there are several", () => {
    const offers = buildOffers(
      product({ variants: [variant({ id: "v1", title: "S" }), variant({ id: "v2", title: " " })] }),
      context()
    )
    expect(offers.map((o) => [o.name, o.productName])).toEqual([
      ["Shirt S", "Shirt"],
      ["Shirt", "Shirt"],
    ])
  })

  it("names the only variant's offer after the product", () => {
    const [offer] = buildOffers(product({ variants: [variant({ title: "Default variant" })] }), context())
    expect(offer.name).toBe("Shirt")
  })

  it("writes no offers for a product without variants", () => {
    const ctx = context()
    expect(buildOffers(product({ variants: [] }), ctx)).toEqual([])
    expect(buildOffers(product({ variants: null }), ctx)).toEqual([])
    expect(ctx.logger.debug).toHaveBeenCalledWith(expect.stringContaining("prod_1 has no variants"))
  })

  it.each(["draft", "proposed", "rejected"])(
    "sets productActivity N on every offer of a %s product",
    (status) => {
      const offers = buildOffers(
        product({ status, variants: [variant({ id: "v1" }), variant({ id: "v2" })] }),
        context()
      )
      expect(offers.map((o) => o.productActivity)).toEqual(["N", "N"])
    }
  )

  it("leaves productActivity out for a published product", () => {
    const [offer] = buildOffers(product(), context())
    expect(offer).not.toHaveProperty("productActivity")
  })

  it("takes the price from the context and leaves it out when there is none", () => {
    const offers = buildOffers(
      product({ variants: [variant({ id: "v1" }), variant({ id: "v2" })] }),
      context({ prices: new Map([["v1", 14000]]) })
    )
    expect(offers[0].price).toBe(14000)
    expect(offers[1]).not.toHaveProperty("price")
  })

  it("writes the quantity, a negative one as zero", () => {
    const offers = buildOffers(
      product({ variants: [variant({ id: "v1" }), variant({ id: "v2" }), variant({ id: "v3" })] }),
      context({ availability: new Map([["v1", 16], ["v2", -3], ["v3", null]]) })
    )
    expect(offers[0].quantity).toBe(16)
    expect(offers[1].quantity).toBe(0)
    expect(offers[2]).not.toHaveProperty("quantity")
  })

  it("leaves the quantity out when the variant does not manage inventory", () => {
    const [offer] = buildOffers(
      product({ variants: [variant({ manage_inventory: false })] }),
      context({ availability: new Map([["variant_1", 0]]) })
    )
    expect(offer).not.toHaveProperty("quantity")
  })

  it("writes the SKU as xmlId and as the article param", () => {
    const [offer] = buildOffers(product({ variants: [variant({ sku: " SKU-1 " })] }), context())
    expect(offer.xmlId).toBe("SKU-1")
    expect(offer.params[0]).toEqual({ code: "article", name: "Article", value: "SKU-1" })
  })

  it("leaves xmlId and article out without a SKU", () => {
    const [offer] = buildOffers(product(), context())
    expect(offer).not.toHaveProperty("xmlId")
    expect(offer.params).toEqual([])
  })

  it("writes the option values as params with the same codes on every variant", () => {
    const options = [
      { id: "opt_color", title: "Цвет" },
      { id: "opt_material", title: "Материал" },
      { id: "opt_weight", title: "Weight" },
    ]
    const offers = buildOffers(
      product({
        options,
        variants: [
          variant({
            id: "v1",
            options: [
              { value: "Белый", option: options[0] },
              { value: "Хлопок", option_id: "opt_material" },
              { value: "Light", option: options[2] },
            ],
          }),
          variant({
            id: "v2",
            options: [
              { value: "Чёрный", option: options[0] },
              { value: " ", option: options[1] },
            ],
          }),
        ],
      }),
      context()
    )
    expect(offers[0].params).toEqual([
      { code: "color", name: "Цвет", value: "Белый" },
      { code: "material", name: "Материал", value: "Хлопок" },
      { code: "weight_2", name: "Weight", value: "Light" },
    ])
    expect(offers[1].params).toEqual([{ code: "color", name: "Цвет", value: "Чёрный" }])
  })

  it("gives a code to an option the product did not list", () => {
    const [offer] = buildOffers(
      product({
        options: [],
        variants: [variant({ options: [{ value: "XL", option: { id: "opt_size", title: "Size" } }] })],
      }),
      context()
    )
    expect(offer.params).toEqual([{ code: "size", name: "Size", value: "XL" }])
  })

  it("skips an option value without an option", () => {
    const [offer] = buildOffers(
      product({ variants: [variant({ options: [{ value: "X" }, { value: "Y", option_id: "unknown" }] })] }),
      context()
    )
    expect(offer.params).toEqual([])
  })

  it("puts the thumbnail first and drops repeats and relative pictures", () => {
    const [offer] = buildOffers(
      product({
        thumbnail: "https://cdn.example/b.png",
        images: [
          { url: "https://cdn.example/a.png" },
          { url: "https://cdn.example/b.png" },
          { url: "/static/c.png" },
        ],
      }),
      context()
    )
    expect(offer.pictures).toEqual(["https://cdn.example/b.png", "https://cdn.example/a.png"])
  })

  it("lists the product's categories once each", () => {
    const [offer] = buildOffers(
      product({ categories: [{ id: "pcat_1" }, { id: "pcat_2" }, { id: "pcat_1" }] }),
      context()
    )
    expect(offer.categoryIds).toEqual(["pcat_1", "pcat_2"])
  })

  it("builds the URL from the template and the handle", () => {
    const ctx = context({ productUrlTemplate: "https://shop.example/{handle}?ref={handle}" })
    expect(buildOffers(product(), ctx)[0].url).toBe("https://shop.example/shirt?ref=shirt")
    expect(buildOffers(product({ handle: "футболка" }), ctx)[0].url).toBe(
      "https://shop.example/%D1%84%D1%83%D1%82%D0%B1%D0%BE%D0%BB%D0%BA%D0%B0?ref=%D1%84%D1%83%D1%82%D0%B1%D0%BE%D0%BB%D0%BA%D0%B0"
    )
  })

  it("writes no URL without a template or a handle", () => {
    expect(buildOffers(product(), context())[0]).not.toHaveProperty("url")
    expect(
      buildOffers(product({ handle: null }), context({ productUrlTemplate: "https://s.example/{handle}" }))[0]
    ).not.toHaveProperty("url")
  })

  it("takes weight and dimensions from the variant, then from the product, in ICML units", () => {
    const [offer] = buildOffers(
      product({
        weight: 2000,
        length: 1000,
        width: 508,
        height: 1500,
        variants: [variant({ weight: 500, length: null })],
      }),
      context({ weightUnit: "g", dimensionUnit: "mm" })
    )
    expect(offer.weight).toBe(0.5)
    expect(offer.dimensions).toEqual({ length: 100, width: 50.8, height: 150 })
  })

  it("writes dimensions only when all three sides are known", () => {
    const [offer] = buildOffers(
      product({ length: 10, width: 10, variants: [variant()] }),
      context()
    )
    expect(offer).not.toHaveProperty("dimensions")
    expect(offer).not.toHaveProperty("weight")
  })

  it("takes the first barcode of barcode, ean and upc", () => {
    const offers = buildOffers(
      product({
        variants: [
          variant({ id: "v1", barcode: "111", ean: "222" }),
          variant({ id: "v2", barcode: " ", ean: "222", upc: "333" }),
          variant({ id: "v3", upc: "333" }),
          variant({ id: "v4" }),
        ],
      }),
      context()
    )
    expect(offers.map((o) => o.barcode)).toEqual(["111", "222", "333", undefined])
  })
})
