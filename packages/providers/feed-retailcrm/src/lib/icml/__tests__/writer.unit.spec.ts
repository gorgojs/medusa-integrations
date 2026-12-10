import { Writable } from "stream"

import type { IcmlOffer } from "../types"
import { escapeXml, formatCatalogDate, IcmlWriter, serializeOffer } from "../writer"
import { memoryStream, mockLogger, parseIcml } from "./helpers"

const DATE = new Date(Date.UTC(2013, 5, 20, 10, 9, 18))

// Offer 115 from the example in the ICML documentation.
const docOffer: IcmlOffer = {
  id: "115",
  productId: "43",
  quantity: 16,
  url: "http://testbitrix.test/catalog/shelves/rack_2_sectional/",
  price: 14000,
  purchasePrice: 13200,
  categoryIds: ["3"],
  pictures: [
    "http://testbitrix.test/upload/iblock/d2b/d2b25cbdc1f76b8b1672f5e8d1ec6589.JPG",
    "http://testbitrix.test/upload/iblock/d2b/d2b25cbdc1f76b8b1672f5e8d1ec6590.JPG",
  ],
  name: "Стеллаж 2-х секционный",
  xmlId: "82",
  productName: "Стеллаж 2-х секционный",
  params: [
    { name: "Артикул", code: "article", value: "789789" },
    { name: "Размер", code: "size", value: "двухъярусная" },
    { name: "Цвет", code: "color", value: "белый" },
  ],
  vendor: "Riotto",
  unit: { code: "pcs", name: "Штука", sym: "шт." },
  vatRate: "none",
  dimensions: { length: 100, width: 50.8, height: 150 },
  weight: 50,
  barcode: "012485ab",
  markingProvider: "chestny_znak",
}

const offer = (id: string, overrides: Partial<IcmlOffer> = {}): IcmlOffer => ({
  id,
  productId: "prod_1",
  name: `Offer ${id}`,
  productName: "Product",
  categoryIds: [],
  pictures: [],
  params: [],
  ...overrides,
})

const writeFile = async (
  offers: IcmlOffer[][],
  categories = [{ id: "2", name: "Офисная мебель" }, { id: "3", parentId: "2", name: "Стеллажи" }]
) => {
  const { stream, text } = memoryStream()
  const logger = mockLogger()
  const writer = new IcmlWriter(stream, logger)
  await writer.start({ name: "Интернет-магазин", company: "Компания", date: DATE })
  await writer.writeCategories(categories)
  for (const batch of offers) {
    await writer.writeOffers(batch)
  }
  await writer.end()
  return { xml: text(), logger, writer }
}

describe("escapeXml", () => {
  it("escapes the five XML characters", () => {
    expect(escapeXml(`<a href="x">Tom & 'Jerry'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;Tom &amp; &apos;Jerry&apos;&lt;/a&gt;"
    )
  })

  it("removes characters XML 1.0 forbids", () => {
    expect(escapeXml("a\u0000b\u001Bc")).toBe("abc")
    expect(escapeXml(null)).toBe("")
  })
})

describe("formatCatalogDate", () => {
  it("writes YYYY-MM-DD HH:mm:ss in UTC", () => {
    expect(formatCatalogDate(DATE)).toBe("2013-06-20 10:09:18")
    expect(formatCatalogDate(new Date(Date.UTC(2026, 0, 2, 3, 4, 5)))).toBe("2026-01-02 03:04:05")
  })
})

describe("serializeOffer", () => {
  it("writes the elements in the order of the documentation example", () => {
    const tags = Array.from(
      serializeOffer({ ...docOffer, activity: "Y", productActivity: "N" }).matchAll(/<(\w+)/g),
      (m) => m[1]
    )
    expect(Array.from(new Set(tags))).toEqual([
      "offer",
      "activity",
      "productActivity",
      "url",
      "price",
      "purchasePrice",
      "categoryId",
      "picture",
      "name",
      "xmlId",
      "productName",
      "param",
      "vendor",
      "unit",
      "vatRate",
      "dimensions",
      "weight",
      "barcode",
      "markingProvider",
    ])
  })

  it("writes the documentation example offer with the same values", () => {
    const xml = serializeOffer(docOffer)
    expect(xml).toContain(`<offer id="115" productId="43" quantity="16">`)
    expect(xml).toContain("<price>14000.00</price>")
    expect(xml).toContain("<dimensions>100/50.8/150</dimensions>")
    expect(xml).toContain(`<param name="Цвет" code="color">белый</param>`)
    expect(xml).toContain(`<unit code="pcs" name="Штука" sym="шт." />`)
  })

  it("leaves out what the offer does not have", () => {
    const xml = serializeOffer(offer("v1"))
    expect(xml).toBe(
      `      <offer id="v1" productId="prod_1">\n` +
        `        <name>Offer v1</name>\n` +
        `        <productName>Product</productName>\n` +
        `      </offer>\n`
    )
  })

  it("writes a zero quantity and a zero price", () => {
    const xml = serializeOffer(offer("v1", { quantity: 0, price: 0 }))
    expect(xml).toContain(`quantity="0"`)
    expect(xml).toContain("<price>0.00</price>")
  })
})

describe("IcmlWriter", () => {
  it("writes a document that parses back to the same values", async () => {
    const { xml, writer } = await writeFile([[docOffer], [offer("v2", { categoryIds: ["2"] })]])
    expect(xml.startsWith(`<?xml version="1.0" encoding="UTF-8"?>\n<yml_catalog date="2013-06-20 10:09:18">`)).toBe(true)

    const { yml_catalog } = parseIcml(xml)
    const shop = yml_catalog.shop
    expect(yml_catalog["@date"]).toBe("2013-06-20 10:09:18")
    expect(shop.name).toBe("Интернет-магазин")
    expect(shop.company).toBe("Компания")
    expect(shop.categories.category).toEqual([
      { "@id": "2", "#text": "Офисная мебель" },
      { "@id": "3", "@parentId": "2", "#text": "Стеллажи" },
    ])

    const [first, second] = shop.offers.offer
    expect(first["@id"]).toBe("115")
    expect(first["@productId"]).toBe("43")
    expect(first["@quantity"]).toBe("16")
    expect(first.url).toBe(docOffer.url)
    expect(first.price).toBe("14000.00")
    expect(first.purchasePrice).toBe("13200.00")
    expect(first.categoryId).toEqual(["3"])
    expect(first.picture).toEqual(docOffer.pictures)
    expect(first.name).toBe(docOffer.name)
    expect(first.xmlId).toBe("82")
    expect(first.productName).toBe(docOffer.productName)
    expect(first.param).toEqual([
      { "@name": "Артикул", "@code": "article", "#text": "789789" },
      { "@name": "Размер", "@code": "size", "#text": "двухъярусная" },
      { "@name": "Цвет", "@code": "color", "#text": "белый" },
    ])
    expect(first.vendor).toBe("Riotto")
    expect(first.unit).toEqual({ "@code": "pcs", "@name": "Штука", "@sym": "шт." })
    expect(first.vatRate).toBe("none")
    expect(first.dimensions).toBe("100/50.8/150")
    expect(first.weight).toBe("50")
    expect(first.barcode).toBe("012485ab")
    expect(first.markingProvider).toBe("chestny_znak")

    expect(second["@id"]).toBe("v2")
    expect(second.categoryId).toEqual(["2"])
    expect(writer.offersWritten).toBe(2)
    expect(writer.offersSkipped).toBe(0)
  })

  it("escapes text and attributes and drops forbidden characters", async () => {
    const name = `Shirt <b>"Tom & 'Jerry'"</b>\u0001\u000B`
    const { xml } = await writeFile(
      [[offer("v&1", { name, params: [{ code: "note", name: `A "q" <x>`, value: "1 < 2 & 3 > 2" }] })]],
      [{ id: "c<1>", name: "Cat & Dog" }]
    )
    const shop = parseIcml(xml).yml_catalog.shop
    const [parsedOffer] = shop.offers.offer
    expect(parsedOffer["@id"]).toBe("v&1")
    expect(parsedOffer.name).toBe(`Shirt <b>"Tom & 'Jerry'"</b>`)
    expect(parsedOffer.param[0]["@name"]).toBe(`A "q" <x>`)
    expect(parsedOffer.param[0]["#text"]).toBe("1 < 2 & 3 > 2")
    expect(shop.categories.category[0]["@id"]).toBe("c<1>")
    expect(shop.categories.category[0]["#text"]).toBe("Cat & Dog")
    expect(xml).not.toMatch(/[\u0001\u000B]/)
  })

  it("writes parents before children and puts an orphan or a loop at the root", async () => {
    const { xml, logger } = await writeFile(
      [[]],
      [
        { id: "c3", parentId: "c2", name: "Grandchild" },
        { id: "c2", parentId: "c1", name: "Child" },
        { id: "c1", name: "Root" },
        { id: "c4", parentId: "missing", name: "Orphan" },
        { id: "c5", parentId: "c6", name: "Loop A" },
        { id: "c6", parentId: "c5", name: "Loop B" },
        { id: "c1", name: "Repeated" },
      ]
    )
    const categories = parseIcml(xml).yml_catalog.shop.categories.category
    expect(categories.map((c: any) => [c["@id"], c["@parentId"]])).toEqual([
      ["c1", undefined],
      ["c2", "c1"],
      ["c3", "c2"],
      ["c4", undefined],
      ["c6", undefined],
      ["c5", "c6"],
    ])
    const warnings = logger.warn.mock.calls.map((call) => call[0])
    expect(warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining("category c4: parent missing is not in the file"),
        expect.stringContaining("makes a loop"),
        expect.stringContaining("category c1 is repeated"),
      ])
    )
  })

  it("drops categoryIds of categories the file does not have", async () => {
    const { xml } = await writeFile([[offer("v1", { categoryIds: ["3", "99"] })]])
    expect(parseIcml(xml).yml_catalog.shop.offers.offer[0].categoryId).toEqual(["3"])
  })

  it("skips an invalid offer and a repeated id and counts them", async () => {
    const { xml, writer, logger } = await writeFile([
      [offer("v1"), offer("x".repeat(256))],
      [offer("v1", { name: "Again" }), offer("v2")],
    ])
    const offers = parseIcml(xml).yml_catalog.shop.offers.offer
    expect(offers.map((o: any) => [o["@id"], o.name])).toEqual([
      ["v1", "Offer v1"],
      ["v2", "Offer v2"],
    ])
    expect(writer.offersWritten).toBe(2)
    expect(writer.offersSkipped).toBe(2)
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("offer v1 is repeated"))
  })

  it("cuts a long shop name and leaves out an empty company", async () => {
    const { stream, text } = memoryStream()
    const logger = mockLogger()
    const writer = new IcmlWriter(stream, logger)
    await writer.start({ name: "s".repeat(300), company: "", date: DATE })
    await writer.end()
    const { shop } = parseIcml(text()).yml_catalog
    expect(shop.name).toHaveLength(255)
    expect(shop).not.toHaveProperty("company")
    expect(shop.categories).toBe("")
    expect(shop.offers).toBe("")
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("shop: name is longer than 255"))
  })

  it("writes empty categories when offers come first", async () => {
    const { stream, text } = memoryStream()
    const writer = new IcmlWriter(stream, mockLogger())
    await writer.start({ name: "Shop", date: DATE })
    await writer.writeOffers([offer("v1", { categoryIds: ["c1"] })])
    await writer.end()
    const { shop } = parseIcml(text()).yml_catalog
    expect(shop.categories).toBe("")
    expect(shop.offers.offer[0]).not.toHaveProperty("categoryId")
  })

  it("refuses calls out of order", async () => {
    const { stream } = memoryStream()
    const writer = new IcmlWriter(stream, mockLogger())
    await expect(writer.writeCategories([])).rejects.toThrow(`called in state "new"`)
    await expect(writer.writeOffers([])).rejects.toThrow(`expected "offers"`)
    await writer.start({ name: "Shop", date: DATE })
    await expect(writer.start({ name: "Shop", date: DATE })).rejects.toThrow("IcmlWriter.start")
    await writer.writeCategories([])
    await expect(writer.writeCategories([])).rejects.toThrow("IcmlWriter.writeCategories")
    await writer.end()
    await expect(writer.writeOffers([])).rejects.toThrow(`called in state "ended"`)
  })

  it("waits for drain on a slow stream and loses nothing", async () => {
    const chunks: string[] = []
    let maxBuffered = 0
    const stream: Writable = new Writable({
      highWaterMark: 256,
      write(chunk, _encoding, callback) {
        chunks.push(chunk.toString())
        maxBuffered = Math.max(maxBuffered, stream.writableLength)
        setTimeout(callback, 1)
      },
    })
    const onceSpy = jest.spyOn(stream, "once")
    const writer = new IcmlWriter(stream, mockLogger())
    await writer.start({ name: "Shop", date: DATE })
    await writer.writeCategories([])
    const offers = Array.from({ length: 200 }, (_, i) => offer(`v${i}`, { params: [{ code: "n", name: "N", value: "x".repeat(50) }] }))
    await writer.writeOffers(offers)
    await writer.end()

    const xml = chunks.join("")
    expect(xml.length).toBeGreaterThan(30_000)
    expect(parseIcml(xml).yml_catalog.shop.offers.offer).toHaveLength(200)
    expect(onceSpy.mock.calls.filter(([event]) => event === "drain").length).toBeGreaterThan(10)
    // The writer never piles the file up in the stream's buffer.
    expect(maxBuffered).toBeLessThan(2_000)
  })

  it("rejects when the stream fails while the writer waits", async () => {
    const stream = new Writable({
      highWaterMark: 1,
      write(_chunk, _encoding, callback) {
        callback(new Error("upload failed"))
      },
    })
    stream.on("error", () => undefined)
    const writer = new IcmlWriter(stream, mockLogger())
    await expect(
      (async () => {
        await writer.start({ name: "Shop", date: DATE })
        await writer.writeOffers([offer("v1"), offer("v2")])
      })()
    ).rejects.toThrow(/upload failed|destroyed/)
  })

  it("rejects when the stream closes before it drains", async () => {
    const stream = new Writable({
      highWaterMark: 1,
      write(_chunk, _encoding, _callback) {
        // Never calls back: the stream stays full until destroyed.
      },
    })
    const writer = new IcmlWriter(stream, mockLogger())
    const started = writer.start({ name: "Shop", date: DATE })
    setImmediate(() => stream.destroy())
    await expect(started).rejects.toThrow("closed before drain")
  })

  it("refuses to write into a destroyed stream", async () => {
    const { stream } = memoryStream()
    stream.destroy()
    const writer = new IcmlWriter(stream, mockLogger())
    await expect(writer.start({ name: "Shop", date: DATE })).rejects.toThrow("destroyed")
  })
})
