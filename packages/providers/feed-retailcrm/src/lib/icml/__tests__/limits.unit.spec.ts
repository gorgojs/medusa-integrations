import {
  charLength,
  cleanText,
  cleanUrl,
  limit,
  sanitizeCategory,
  sanitizeOffer,
  stripInvalidXml,
} from "../limits"
import type { IcmlOffer } from "../types"
import { mockLogger } from "./helpers"

const offer = (overrides: Partial<IcmlOffer> = {}): IcmlOffer => ({
  id: "variant_1",
  productId: "prod_1",
  name: "Shirt S",
  productName: "Shirt",
  categoryIds: [],
  pictures: [],
  params: [],
  ...overrides,
})

describe("text", () => {
  it("removes characters XML 1.0 forbids and keeps the rest", () => {
    expect(stripInvalidXml("a\u0000b\u0008c\u000Bd\u001Fe￾f")).toBe("abcdef")
    expect(stripInvalidXml("tab\tnl\ncr\r")).toBe("tab\tnl\ncr\r")
    expect(stripInvalidXml("emoji 😀 ок")).toBe("emoji 😀 ок")
  })

  it("removes lone surrogates", () => {
    expect(stripInvalidXml("a\uD800b\uDC00c")).toBe("abc")
  })

  it("cleans and trims any value", () => {
    expect(cleanText("  x\u0001 ")).toBe("x")
    expect(cleanText(null)).toBe("")
    expect(cleanText(undefined)).toBe("")
    expect(cleanText(12)).toBe("12")
  })

  it("counts characters as code points", () => {
    expect(charLength("😀😀")).toBe(2)
    expect("😀😀".length).toBe(4)
  })
})

describe("limit", () => {
  it("returns short text as is", () => {
    const logger = mockLogger()
    expect(limit("a".repeat(255), 255, "name", "offer v", logger)).toHaveLength(255)
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it("cuts long text and warns with the field and the offer", () => {
    const logger = mockLogger()
    expect(limit("a".repeat(300), 255, "name", "offer variant_1", logger)).toHaveLength(255)
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("offer variant_1: name is longer than 255")
    )
  })

  it("does not split a character made of two code units", () => {
    const logger = mockLogger()
    const text = "😀".repeat(300)
    const result = limit(text, 255, "name", "offer v", logger)
    expect(charLength(result)).toBe(255)
    expect(result).toBe("😀".repeat(255))
  })

  it("does not cut text that is long only in code units", () => {
    const logger = mockLogger()
    expect(limit("😀".repeat(200), 255, "name", "offer v", logger)).toBe("😀".repeat(200))
    expect(logger.warn).not.toHaveBeenCalled()
  })
})

describe("cleanUrl", () => {
  it("accepts absolute http and https URLs", () => {
    const logger = mockLogger()
    expect(cleanUrl(" https://shop.example/a.png ", "picture", "offer v", logger)).toBe(
      "https://shop.example/a.png"
    )
    expect(cleanUrl("http://shop.example", "url", "offer v", logger)).toBe("http://shop.example")
    expect(cleanUrl(null, "url", "offer v", logger)).toBeUndefined()
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it.each(["/static/a.png", "ftp://x.example/a", "https://", "https://a.example/b c"])(
    "drops %p with a warning",
    (url) => {
      const logger = mockLogger()
      expect(cleanUrl(url, "picture", "offer v", logger)).toBeUndefined()
      expect(logger.warn).toHaveBeenCalledTimes(1)
    }
  )

  it("drops a URL over 2000 characters instead of cutting it", () => {
    const logger = mockLogger()
    const url = `https://shop.example/${"a".repeat(2000)}`
    expect(cleanUrl(url, "url", "offer v", logger)).toBeUndefined()
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("longer than 2000"))
  })
})

describe("sanitizeCategory", () => {
  it("keeps a valid category", () => {
    const logger = mockLogger()
    expect(sanitizeCategory({ id: "pcat_1", parentId: "pcat_0", name: " Shirts " }, logger)).toEqual({
      id: "pcat_1",
      parentId: "pcat_0",
      name: "Shirts",
    })
    expect(sanitizeCategory({ id: "pcat_1", parentId: null, name: "Shirts" }, logger)).toEqual({
      id: "pcat_1",
      name: "Shirts",
    })
  })

  it("skips a category with a long id or an empty name", () => {
    const logger = mockLogger()
    expect(sanitizeCategory({ id: "c".repeat(256), name: "X" }, logger)).toBeNull()
    expect(sanitizeCategory({ id: "pcat_1", name: " \u0001 " }, logger)).toBeNull()
    expect(logger.warn).toHaveBeenCalledTimes(2)
  })

  it("cuts a long name", () => {
    const logger = mockLogger()
    expect(sanitizeCategory({ id: "pcat_1", name: "n".repeat(300) }, logger)?.name).toHaveLength(255)
  })
})

describe("sanitizeOffer", () => {
  it("keeps a valid offer as it is", () => {
    const logger = mockLogger()
    const full = offer({
      quantity: 16,
      activity: "Y",
      productActivity: "N",
      url: "https://shop.example/products/shirt",
      price: 14000,
      purchasePrice: 13200,
      categoryIds: ["pcat_1"],
      pictures: ["https://shop.example/a.png"],
      xmlId: "SKU-1",
      params: [{ code: "article", name: "Article", value: "SKU-1" }],
      vendor: "Vendor",
      unit: { code: "pcs", name: "Piece", sym: "pc." },
      vatRate: "20",
      dimensions: { length: 100, width: 50.8, height: 150 },
      weight: 2.05,
      barcode: "012485ab",
      markingProvider: "chestny_znak",
    })
    expect(sanitizeOffer(full, logger, new Set(["pcat_1"]))).toEqual(full)
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it("skips an offer whose id or productId is longer than 255 characters", () => {
    const logger = mockLogger()
    expect(sanitizeOffer(offer({ id: "v".repeat(256) }), logger)).toBeNull()
    expect(sanitizeOffer(offer({ productId: "p".repeat(256) }), logger)).toBeNull()
    expect(sanitizeOffer(offer({ id: " " }), logger)).toBeNull()
    expect(logger.warn).toHaveBeenCalledTimes(3)
    expect(logger.warn.mock.calls[0][0]).toContain("offer skipped")
  })

  it("cuts long names, xmlId and vendor and warns for each", () => {
    const logger = mockLogger()
    const result = sanitizeOffer(
      offer({
        name: "n".repeat(300),
        productName: "p".repeat(300),
        xmlId: "x".repeat(300),
        vendor: "v".repeat(300),
      }),
      logger
    )
    expect(result?.name).toHaveLength(255)
    expect(result?.productName).toHaveLength(255)
    expect(result?.xmlId).toHaveLength(255)
    expect(result?.vendor).toHaveLength(255)
    expect(logger.warn).toHaveBeenCalledTimes(4)
  })

  it("fills one name from the other and skips an offer with none", () => {
    const logger = mockLogger()
    expect(sanitizeOffer(offer({ name: "" }), logger)?.name).toBe("Shirt")
    expect(sanitizeOffer(offer({ productName: "" }), logger)?.productName).toBe("Shirt S")
    expect(sanitizeOffer(offer({ name: "", productName: " " }), logger)).toBeNull()
  })

  it("cuts a param value at 500 and drops a param with a bad code or no value", () => {
    const logger = mockLogger()
    const result = sanitizeOffer(
      offer({
        params: [
          { code: "material", name: "Material", value: "m".repeat(600) },
          { code: "bad code", name: "Bad", value: "x" },
          { code: "c".repeat(51), name: "Long", value: "x" },
          { code: "empty", name: "Empty", value: " " },
          { code: "noname", name: "", value: "x" },
        ],
      }),
      logger
    )
    expect(result?.params).toEqual([
      { code: "material", name: "Material", value: "m".repeat(500) },
      { code: "noname", name: "noname", value: "x" },
    ])
    expect(logger.warn).toHaveBeenCalledTimes(3)
  })

  it("drops categoryIds the file does not have", () => {
    const logger = mockLogger()
    const result = sanitizeOffer(
      offer({ categoryIds: ["pcat_1", "pcat_2", "pcat_1", ""] }),
      logger,
      new Set(["pcat_1"])
    )
    expect(result?.categoryIds).toEqual(["pcat_1"])
    expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining("pcat_2"))
  })

  it("keeps all categoryIds when no set is given", () => {
    const logger = mockLogger()
    expect(sanitizeOffer(offer({ categoryIds: ["a", "b"] }), logger)?.categoryIds).toEqual(["a", "b"])
  })

  it("drops bad pictures and repeats", () => {
    const logger = mockLogger()
    const result = sanitizeOffer(
      offer({ pictures: ["https://a.example/1.png", "/2.png", "https://a.example/1.png"] }),
      logger
    )
    expect(result?.pictures).toEqual(["https://a.example/1.png"])
  })

  it.each([
    ["quantity", -1],
    ["quantity", 100_000_000],
    ["price", -0.01],
    ["price", 100_000_000],
    ["purchasePrice", Number.NaN],
    ["weight", 0],
    ["weight", 10_000_000],
  ] as const)("drops %s %p with a warning", (field, value) => {
    const logger = mockLogger()
    const result = sanitizeOffer(offer({ [field]: value }), logger)
    expect(result).not.toHaveProperty(field)
    expect(logger.warn).toHaveBeenCalledTimes(1)
  })

  it("rounds numbers to the precision ICML keeps", () => {
    const logger = mockLogger()
    const result = sanitizeOffer(
      offer({ price: 10.006, quantity: 3, weight: 1.23456, dimensions: { length: 1.23456, width: 2, height: 3 } }),
      logger
    )
    expect(result?.price).toBe(10.01)
    expect(result?.weight).toBe(1.235)
    expect(result?.dimensions).toEqual({ length: 1.235, width: 2, height: 3 })
  })

  it("keeps quantity at the edges of its range", () => {
    const logger = mockLogger()
    expect(sanitizeOffer(offer({ quantity: 0 }), logger)?.quantity).toBe(0)
    expect(sanitizeOffer(offer({ quantity: 99_999_999 }), logger)?.quantity).toBe(99_999_999)
  })

  it("drops all dimensions when one side is invalid", () => {
    const logger = mockLogger()
    const result = sanitizeOffer(
      offer({ dimensions: { length: 10, width: 0, height: 10 } }),
      logger
    )
    expect(result).not.toHaveProperty("dimensions")
  })

  it.each(["0124-85", "штрихкод", "a b", "b".repeat(256)])("drops barcode %p", (barcode) => {
    const logger = mockLogger()
    expect(sanitizeOffer(offer({ barcode }), logger)).not.toHaveProperty("barcode")
    expect(logger.warn).toHaveBeenCalledTimes(1)
  })

  it("checks activity, unit, vatRate and markingProvider", () => {
    const logger = mockLogger()
    const result = sanitizeOffer(
      offer({
        activity: "X" as any,
        unit: { code: "1pcs" },
        vatRate: "twenty",
        markingProvider: "other" as any,
      }),
      logger
    )
    expect(result).not.toHaveProperty("activity")
    expect(result).not.toHaveProperty("unit")
    expect(result).not.toHaveProperty("vatRate")
    expect(result).not.toHaveProperty("markingProvider")
    expect(logger.warn).toHaveBeenCalledTimes(3)
  })

  it("accepts vatRate none and a unit without a name, and cuts sym to 5", () => {
    const logger = mockLogger()
    const result = sanitizeOffer(
      offer({ vatRate: "none", unit: { code: "meter", sym: "metres" } }),
      logger
    )
    expect(result?.vatRate).toBe("none")
    expect(result?.unit).toEqual({ code: "meter", sym: "metre" })
  })

  it("warns about a value that is not a number", () => {
    const logger = mockLogger()
    expect(sanitizeOffer(offer({ price: "abc" as any }), logger)).not.toHaveProperty("price")
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("is not a number"))
  })
})
