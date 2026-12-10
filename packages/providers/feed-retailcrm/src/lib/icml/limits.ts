import type { Logger } from "@medusajs/framework/types"

import { PARAM_CODE_MAX } from "./codes"
import { round, toNumber } from "./units"
import type { IcmlCategory, IcmlOffer, IcmlParam } from "./types"

/**
 * Value limits from the ICML documentation. A value over a text limit is cut
 * and logged; a number out of range is dropped and logged.
 */
export const LIMITS = {
  id: 255,
  text: 255,
  url: 2000,
  paramValue: 500,
  unitSym: 5,
  quantity: 99_999_999,
  price: 99_999_999,
  weight: 9_999_999,
  dimension: 999_999_999,
} as const

// Characters XML 1.0 forbids, lone surrogates included (the `u` flag makes
// the ranges match whole code points only).
const INVALID_XML_CHARS =
  /[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu

/**
 * Removes the characters XML 1.0 forbids. Does not trim.
 */
export const stripInvalidXml = (value: string): string =>
  value.replace(INVALID_XML_CHARS, "")

/**
 * Text as it goes into the file: a string, without forbidden characters,
 * trimmed.
 */
export const cleanText = (value: unknown): string =>
  value === null || value === undefined
    ? ""
    : stripInvalidXml(String(value)).trim()

/**
 * Length in characters (code points), as RetailCRM counts it.
 */
export const charLength = (value: string): number => {
  let length = 0
  for (const _ of value) {
    length++
  }
  return length
}

const cut = (value: string, max: number): string =>
  Array.from(value).slice(0, max).join("").trim()

/**
 * Cleans `value` and cuts it to `max` characters. A cut is logged at `warn`
 * with the field and where it is (`offer <id>`, `category <id>`).
 */
export const limit = (
  value: unknown,
  max: number,
  field: string,
  where: string,
  logger: Logger
): string => {
  const text = cleanText(value)
  if (text.length <= max || charLength(text) <= max) {
    return text
  }
  logger.warn(
    `IcmlWriter: ${where}: ${field} is longer than ${max} characters, cut to ${max}`
  )
  return cut(text, max)
}

const HTTP_URL = /^https?:\/\/[^\s/?#]+/i

/**
 * An absolute http(s) URL up to 2000 characters, or `undefined`. A cut URL
 * would point elsewhere, so a long one is dropped, not cut.
 */
export const cleanUrl = (
  value: unknown,
  field: string,
  where: string,
  logger: Logger
): string | undefined => {
  const url = cleanText(value)
  if (!url) {
    return undefined
  }
  if (!HTTP_URL.test(url) || /\s/.test(url)) {
    logger.warn(
      `IcmlWriter: ${where}: ${field} "${cut(url, 100)}" is not an absolute http(s) URL, skipped`
    )
    return undefined
  }
  if (url.length > LIMITS.url) {
    logger.warn(
      `IcmlWriter: ${where}: ${field} is longer than ${LIMITS.url} characters, skipped`
    )
    return undefined
  }
  return url
}

const cleanNumber = (
  value: unknown,
  { min, max, digits, positive }: {
    min: number
    max: number
    digits: number
    positive?: boolean
  },
  field: string,
  where: string,
  logger: Logger
): number | undefined => {
  if (value === undefined || value === null) {
    return undefined
  }
  const number = toNumber(value)
  if (number === undefined) {
    logger.warn(`IcmlWriter: ${where}: ${field} "${value}" is not a number, skipped`)
    return undefined
  }
  const rounded = round(number, digits)
  if (rounded < min || rounded > max || (positive && rounded <= 0)) {
    logger.warn(
      `IcmlWriter: ${where}: ${field} ${number} is outside ${min}..${max}, skipped`
    )
    return undefined
  }
  return rounded
}

const ID_OK = (id: string) => id.length > 0 && charLength(id) <= LIMITS.id

const PARAM_CODE = /^[A-Za-z0-9_]+$/
const BARCODE = /^[0-9A-Za-z]+$/
const UNIT_CODE = /^[a-z][A-Za-z0-9_-]*$/
const VAT_RATE = /^(none|\d{1,2}(\.\d{1,2})?)$/
const MARKING_PROVIDERS = new Set(["chestny_znak", "giis_dmdk", "none"])

const unique = <T>(values: T[]): T[] => Array.from(new Set(values))

/**
 * Checks a category against the ICML limits. Returns `null` for one that
 * cannot be written: an empty or too long id, or an empty name.
 */
export const sanitizeCategory = (
  category: IcmlCategory,
  logger: Logger
): IcmlCategory | null => {
  const id = cleanText(category.id)
  if (!ID_OK(id)) {
    logger.warn(
      `IcmlWriter: category "${cut(id, 100)}": id is empty or longer than ${LIMITS.id} characters, category skipped`
    )
    return null
  }
  const where = `category ${id}`
  const name = limit(category.name, LIMITS.text, "name", where, logger)
  if (!name) {
    logger.warn(`IcmlWriter: ${where}: name is empty, category skipped`)
    return null
  }
  const parentId = cleanText(category.parentId)
  return parentId ? { id, parentId, name } : { id, name }
}

const sanitizeParams = (
  params: IcmlParam[],
  where: string,
  logger: Logger
): IcmlParam[] => {
  const result: IcmlParam[] = []
  for (const param of params ?? []) {
    const code = cleanText(param.code)
    if (!PARAM_CODE.test(code) || code.length > PARAM_CODE_MAX) {
      logger.warn(
        `IcmlWriter: ${where}: param code "${cut(code, 60)}" is not [A-Za-z0-9_] up to ${PARAM_CODE_MAX} characters, param skipped`
      )
      continue
    }
    const value = limit(param.value, LIMITS.paramValue, `param ${code}`, where, logger)
    if (!value) {
      continue
    }
    const name =
      limit(param.name, LIMITS.text, `param ${code} name`, where, logger) ||
      code
    result.push({ code, name, value })
  }
  return result
}

/**
 * Brings an offer within the ICML limits, so that RetailCRM does not reject
 * it. Text over a limit is cut, a value in a wrong format is dropped, and
 * both are logged at `warn` with the offer id. Returns `null` for an offer
 * that cannot be written at all: an empty or too long `id` or `productId`,
 * or no name.
 *
 * `categoryIds` not in `knownCategoryIds` are dropped when the set is given:
 * RetailCRM needs every `categoryId` to point to a category in the file.
 */
export const sanitizeOffer = (
  offer: IcmlOffer,
  logger: Logger,
  knownCategoryIds?: Set<string>
): IcmlOffer | null => {
  const id = cleanText(offer.id)
  const productId = cleanText(offer.productId)
  if (!ID_OK(id) || !ID_OK(productId)) {
    logger.warn(
      `IcmlWriter: offer "${cut(id, 100)}" of product "${cut(productId, 100)}": id or productId is empty or longer than ${LIMITS.id} characters, offer skipped`
    )
    return null
  }

  const where = `offer ${id}`
  let name = limit(offer.name, LIMITS.text, "name", where, logger)
  let productName = limit(offer.productName, LIMITS.text, "productName", where, logger)
  name ||= productName
  productName ||= name
  if (!name) {
    logger.warn(`IcmlWriter: ${where}: name and productName are empty, offer skipped`)
    return null
  }

  const result: IcmlOffer = {
    id,
    productId,
    name,
    productName,
    categoryIds: unique((offer.categoryIds ?? []).map(cleanText)).filter(
      (categoryId) => {
        if (!categoryId) {
          return false
        }
        if (knownCategoryIds && !knownCategoryIds.has(categoryId)) {
          logger.debug(
            `IcmlWriter: ${where}: category ${categoryId} is not in the file, categoryId skipped`
          )
          return false
        }
        return true
      }
    ),
    pictures: unique(
      (offer.pictures ?? [])
        .map((picture) => cleanUrl(picture, "picture", where, logger))
        .filter((picture): picture is string => Boolean(picture))
    ),
    params: sanitizeParams(offer.params, where, logger),
  }

  const quantity = cleanNumber(
    offer.quantity,
    { min: 0, max: LIMITS.quantity, digits: 0 },
    "quantity",
    where,
    logger
  )
  if (quantity !== undefined) {
    result.quantity = quantity
  }

  for (const field of ["activity", "productActivity"] as const) {
    const value = offer[field]
    if (value === "Y" || value === "N") {
      result[field] = value
    }
  }

  const url = cleanUrl(offer.url, "url", where, logger)
  if (url) {
    result.url = url
  }

  for (const field of ["price", "purchasePrice"] as const) {
    const value = cleanNumber(
      offer[field],
      { min: 0, max: LIMITS.price, digits: 2 },
      field,
      where,
      logger
    )
    if (value !== undefined) {
      result[field] = value
    }
  }

  for (const field of ["xmlId", "vendor"] as const) {
    const value = limit(offer[field], LIMITS.text, field, where, logger)
    if (value) {
      result[field] = value
    }
  }

  if (offer.unit) {
    const code = cleanText(offer.unit.code)
    if (UNIT_CODE.test(code)) {
      result.unit = { code }
      const unitName = limit(offer.unit.name, LIMITS.text, "unit name", where, logger)
      const sym = limit(offer.unit.sym, LIMITS.unitSym, "unit sym", where, logger)
      if (unitName) {
        result.unit.name = unitName
      }
      if (sym) {
        result.unit.sym = sym
      }
    } else {
      logger.warn(`IcmlWriter: ${where}: unit code "${cut(code, 60)}" is invalid, unit skipped`)
    }
  }

  const vatRate = cleanText(offer.vatRate)
  if (vatRate) {
    if (VAT_RATE.test(vatRate)) {
      result.vatRate = vatRate
    } else {
      logger.warn(`IcmlWriter: ${where}: vatRate "${cut(vatRate, 60)}" is not a percent or none, skipped`)
    }
  }

  if (offer.dimensions) {
    const sides = (["length", "width", "height"] as const).map((side) =>
      cleanNumber(
        offer.dimensions![side],
        { min: 0, max: LIMITS.dimension, digits: 3, positive: true },
        `dimensions ${side}`,
        where,
        logger
      )
    )
    if (sides.every((side) => side !== undefined)) {
      const [length, width, height] = sides as number[]
      result.dimensions = { length, width, height }
    }
  }

  const weight = cleanNumber(
    offer.weight,
    { min: 0, max: LIMITS.weight, digits: 3, positive: true },
    "weight",
    where,
    logger
  )
  if (weight !== undefined) {
    result.weight = weight
  }

  const barcode = cleanText(offer.barcode)
  if (barcode) {
    if (BARCODE.test(barcode) && barcode.length <= LIMITS.text) {
      result.barcode = barcode
    } else {
      logger.warn(
        `IcmlWriter: ${where}: barcode "${cut(barcode, 60)}" is not digits and Latin letters up to ${LIMITS.text} characters, skipped`
      )
    }
  }

  if (offer.markingProvider) {
    if (MARKING_PROVIDERS.has(offer.markingProvider)) {
      result.markingProvider = offer.markingProvider
    } else {
      logger.warn(`IcmlWriter: ${where}: markingProvider "${offer.markingProvider}" is unknown, skipped`)
    }
  }

  return result
}
