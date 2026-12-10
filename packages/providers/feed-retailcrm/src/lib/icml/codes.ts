export const PARAM_CODE_MAX = 50

/**
 * Codes RetailCRM treats specially. `article` carries the SKU; an option
 * that happens to be called "Weight" or "Barcode" must not land in the
 * CRM's weight or barcode field, so these are taken before any option.
 */
export const RESERVED_PARAM_CODES = [
  "article",
  "weight",
  "description",
  "barcode",
] as const

const SPECIAL_CODES: Record<string, string> = {
  цвет: "color",
  color: "color",
  colour: "color",
  размер: "size",
  size: "size",
}

const TRANSLIT: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "kh",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "shch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
  і: "i",
  ї: "yi",
  є: "ye",
  ґ: "g",
  ў: "u",
  ß: "ss",
}

/**
 * Turns any text into `[a-z0-9_]`: Cyrillic is transliterated, accents are
 * dropped, everything else becomes `_`, repeats collapse and the result is
 * cut to `max` characters.
 */
export const toCode = (text: string, max = PARAM_CODE_MAX): string => {
  // Transliterate before decomposing: NFKD would split "й" into "и" and a
  // breve, and the breve is stripped with the Latin accents.
  const latin = Array.from(text.toLowerCase().normalize("NFC"))
    .map((char) => TRANSLIT[char] ?? char)
    .join("")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")

  return latin
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, max)
    .replace(/_$/, "")
}

const withSuffix = (base: string, n: number): string => {
  const suffix = `_${n}`
  return `${base.slice(0, PARAM_CODE_MAX - suffix.length)}${suffix}`
}

/**
 * The `param@code` for an option title. "Цвет", "Color" and "Colour" become
 * `color`, "Размер" and "Size" become `size`, so RetailCRM shows them in its
 * own color and size fields. Any other title is transliterated by
 * {@link toCode}. A code already in `taken` gets `_2`, `_3`, and a title with
 * nothing left becomes `option_<index>`. The code is added to `taken`.
 */
export const paramCode = (
  title: string,
  taken: Set<string>,
  index: number
): string => {
  const normalized = title.trim().toLowerCase()
  const base =
    SPECIAL_CODES[normalized] ?? (toCode(title) || `option_${index}`)

  let code = base
  for (let n = 2; taken.has(code); n++) {
    code = withSuffix(base, n)
  }

  taken.add(code)
  return code
}
