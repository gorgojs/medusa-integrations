import { XMLParser } from "fast-xml-parser"

export type ParsedParam = {
  "@_name": string
  "@_code": string
  "#text": string
}

export type ParsedOffer = {
  "@_id": string
  "@_productId": string
  "@_quantity"?: string
  activity?: string
  productActivity?: string
  url?: string
  price?: string
  categoryId?: string[]
  picture?: string[]
  name: string
  productName: string
  xmlId?: string
  param?: ParsedParam[]
  vendor?: string
  vatRate?: string
  [key: string]: unknown
}

export type ParsedCategory = {
  "@_id": string
  "@_parentId"?: string
  "#text": string
}

export type ParsedIcml = {
  date: string
  name: string
  company?: string
  categories: ParsedCategory[]
  offers: ParsedOffer[]
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) =>
    ["category", "offer", "param", "categoryId", "picture"].includes(name),
})

/**
 * Parses an ICML file into plain objects. Values stay strings, attributes are
 * keyed `@_<name>`, an element with attributes keeps its text under `#text`.
 */
export const parseIcml = (xml: string): ParsedIcml => {
  const parsed = parser.parse(xml)
  const catalog = parsed.yml_catalog
  const shop = catalog.shop
  return {
    date: catalog["@_date"],
    name: shop.name,
    company: shop.company,
    categories: shop.categories?.category ?? [],
    offers: shop.offers?.offer ?? [],
  }
}

export const paramOf = (offer: ParsedOffer, code: string) =>
  (offer.param ?? []).find((param) => param["@_code"] === code)
