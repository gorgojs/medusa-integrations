import { paramCode, RESERVED_PARAM_CODES, toCode } from "../codes"

describe("toCode", () => {
  it("transliterates Cyrillic and lowercases", () => {
    expect(toCode("Материал")).toBe("material")
    expect(toCode("Длина рукава")).toBe("dlina_rukava")
    expect(toCode("Щётка Йод Ёж")).toBe("shchetka_yod_ezh")
    expect(toCode("Їжак Ґудзик Єнот")).toBe("yizhak_gudzik_yenot")
  })

  it("drops Latin accents", () => {
    expect(toCode("Matériau Größe")).toBe("materiau_grosse")
  })

  it("turns everything else into single underscores and trims them", () => {
    expect(toCode("  Fit / Style -- (EU)  ")).toBe("fit_style_eu")
    expect(toCode("a__b")).toBe("a_b")
    expect(toCode("😀 Size")).toBe("size")
  })

  it("cuts to 50 characters without a trailing underscore", () => {
    const code = toCode(`${"a".repeat(49)} b`)
    expect(code).toBe("a".repeat(49))
    expect(toCode("x".repeat(80))).toHaveLength(50)
  })

  it("returns an empty string when nothing is left", () => {
    expect(toCode("!!!")).toBe("")
    expect(toCode("中文")).toBe("")
  })
})

describe("paramCode", () => {
  it.each([
    ["Цвет", "color"],
    ["ЦВЕТ", "color"],
    ["Color", "color"],
    ["colour", "color"],
    [" Размер ", "size"],
    ["SIZE", "size"],
  ])("maps %s to the special code %s", (title, code) => {
    expect(paramCode(title, new Set(), 1)).toBe(code)
  })

  it("adds the code to the taken set", () => {
    const taken = new Set<string>()
    paramCode("Материал", taken, 1)
    expect(taken.has("material")).toBe(true)
  })

  it("adds _2, _3 to a code that is taken", () => {
    const taken = new Set<string>()
    expect(paramCode("Color", taken, 1)).toBe("color")
    expect(paramCode("Цвет", taken, 2)).toBe("color_2")
    expect(paramCode("Colour", taken, 3)).toBe("color_3")
  })

  it("keeps the suffixed code within 50 characters", () => {
    const long = "x".repeat(60)
    const taken = new Set<string>([toCode(long)])
    const code = paramCode(long, taken, 1)
    expect(code).toHaveLength(50)
    expect(code.endsWith("_2")).toBe(true)
  })

  it("gives option_<index> to a title with nothing left", () => {
    expect(paramCode("!!!", new Set(), 3)).toBe("option_3")
  })

  it("never lets an option take a reserved code", () => {
    const taken = new Set<string>(RESERVED_PARAM_CODES)
    expect(paramCode("Weight", taken, 1)).toBe("weight_2")
    expect(paramCode("Article", taken, 2)).toBe("article_2")
    expect(paramCode("Barcode", taken, 3)).toBe("barcode_2")
    expect(paramCode("Description", taken, 4)).toBe("description_2")
  })
})
