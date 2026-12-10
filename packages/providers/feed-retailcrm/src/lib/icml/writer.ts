import type { Writable } from "stream"

import type { Logger } from "@medusajs/framework/types"

import {
  LIMITS,
  limit,
  sanitizeCategory,
  sanitizeOffer,
  stripInvalidXml,
} from "./limits"
import { formatDecimal, formatPrice } from "./units"
import type { IcmlCategory, IcmlOffer, IcmlShop } from "./types"

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
}

/**
 * Escapes text for an element or an attribute and removes the characters
 * XML 1.0 forbids.
 */
export const escapeXml = (value: unknown): string =>
  stripInvalidXml(String(value ?? "")).replace(
    /[&<>"']/g,
    (char) => ENTITIES[char]
  )

const pad = (n: number) => String(n).padStart(2, "0")

/**
 * `yml_catalog@date`: `YYYY-MM-DD HH:mm:ss` in UTC.
 */
export const formatCatalogDate = (date: Date): string =>
  `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate()
  )} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(
    date.getUTCSeconds()
  )}`

const element = (name: string, value: string, indent: string) =>
  `${indent}<${name}>${escapeXml(value)}</${name}>\n`

const attribute = (name: string, value: string | undefined) =>
  value === undefined ? "" : ` ${name}="${escapeXml(value)}"`

/**
 * One `<offer>`, its elements in the order of the example in the ICML
 * documentation. Expects an offer that passed {@link sanitizeOffer}.
 */
export const serializeOffer = (offer: IcmlOffer): string => {
  const i = "        "
  let xml = `      <offer${attribute("id", offer.id)}${attribute(
    "productId",
    offer.productId
  )}${attribute(
    "quantity",
    offer.quantity === undefined ? undefined : String(offer.quantity)
  )}>\n`

  if (offer.activity) xml += element("activity", offer.activity, i)
  if (offer.productActivity)
    xml += element("productActivity", offer.productActivity, i)
  if (offer.url) xml += element("url", offer.url, i)
  if (offer.price !== undefined)
    xml += element("price", formatPrice(offer.price), i)
  if (offer.purchasePrice !== undefined)
    xml += element("purchasePrice", formatPrice(offer.purchasePrice), i)
  for (const categoryId of offer.categoryIds) {
    xml += element("categoryId", categoryId, i)
  }
  for (const picture of offer.pictures) {
    xml += element("picture", picture, i)
  }
  xml += element("name", offer.name, i)
  if (offer.xmlId) xml += element("xmlId", offer.xmlId, i)
  xml += element("productName", offer.productName, i)
  for (const param of offer.params) {
    xml += `${i}<param${attribute("name", param.name)}${attribute(
      "code",
      param.code
    )}>${escapeXml(param.value)}</param>\n`
  }
  if (offer.vendor) xml += element("vendor", offer.vendor, i)
  if (offer.unit) {
    xml += `${i}<unit${attribute("code", offer.unit.code)}${attribute(
      "name",
      offer.unit.name
    )}${attribute("sym", offer.unit.sym)} />\n`
  }
  if (offer.vatRate) xml += element("vatRate", offer.vatRate, i)
  if (offer.dimensions) {
    const { length, width, height } = offer.dimensions
    xml += element(
      "dimensions",
      [length, width, height].map(formatDecimal).join("/"),
      i
    )
  }
  if (offer.weight !== undefined)
    xml += element("weight", formatDecimal(offer.weight), i)
  if (offer.barcode) xml += element("barcode", offer.barcode, i)
  if (offer.markingProvider)
    xml += element("markingProvider", offer.markingProvider, i)

  return `${xml}      </offer>\n`
}

/**
 * Parents before children, so that every `parentId` points to a category
 * written above it. A parent missing from the list, or a loop, leaves the
 * category at the root.
 */
const orderCategories = (
  categories: IcmlCategory[],
  logger: Logger
): IcmlCategory[] => {
  const byId = new Map(categories.map((c) => [c.id, c]))
  const ordered: IcmlCategory[] = []
  const state = new Map<string, "visiting" | "done">()

  const visit = (category: IcmlCategory) => {
    if (state.get(category.id) === "done") {
      return
    }
    state.set(category.id, "visiting")
    let parentId = category.parentId ?? undefined
    if (parentId) {
      const parent = byId.get(parentId)
      if (!parent) {
        logger.warn(
          `IcmlWriter: category ${category.id}: parent ${parentId} is not in the file, written at the root`
        )
        parentId = undefined
      } else if (state.get(parentId) === "visiting") {
        logger.warn(
          `IcmlWriter: category ${category.id}: parent ${parentId} makes a loop, written at the root`
        )
        parentId = undefined
      } else {
        visit(parent)
      }
    }
    state.set(category.id, "done")
    ordered.push(parentId ? { ...category, parentId } : { id: category.id, name: category.name })
  }

  categories.forEach(visit)
  return ordered
}

type WriterState = "new" | "shop" | "offers" | "ended"

/**
 * Writes an ICML file into a stream piece by piece, so that a catalog of any
 * size never sits in memory whole. Waits for `drain` when the stream asks
 * it to. Call `start`, then `writeCategories` once, then `writeOffers` for
 * every batch, then `end`.
 */
export class IcmlWriter {
  private state_: WriterState = "new"
  private categoryIds_ = new Set<string>()
  private offerIds_ = new Set<string>()
  private offersWritten_ = 0
  private offersSkipped_ = 0

  constructor(
    private readonly out: Writable,
    private readonly logger: Logger
  ) {}

  /** Offers written so far. */
  get offersWritten(): number {
    return this.offersWritten_
  }

  /** Offers dropped so far: invalid, or a repeated id. */
  get offersSkipped(): number {
    return this.offersSkipped_
  }

  /**
   * Resolves on `event`, rejects if the stream fails or closes first, so a
   * broken upload never leaves generation waiting forever.
   */
  private waitFor(event: "drain" | "finish"): Promise<void> {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        this.out.off(event, onEvent)
        this.out.off("error", onError)
        this.out.off("close", onClose)
      }
      const onEvent = () => {
        cleanup()
        resolve()
      }
      const onError = (error: Error) => {
        cleanup()
        reject(error)
      }
      const onClose = () => {
        cleanup()
        reject(
          new Error(`IcmlWriter: the output stream closed before ${event}`)
        )
      }
      this.out.once(event, onEvent)
      this.out.once("error", onError)
      this.out.once("close", onClose)
    })
  }

  private async write(chunk: string): Promise<void> {
    if (this.out.destroyed) {
      throw new Error("IcmlWriter: the output stream is destroyed")
    }
    if (!this.out.write(chunk)) {
      await this.waitFor("drain")
    }
  }

  private expect(state: WriterState, method: string) {
    if (this.state_ !== state) {
      throw new Error(
        `IcmlWriter.${method}: called in state "${this.state_}", expected "${state}"`
      )
    }
  }

  async start(shop: IcmlShop): Promise<void> {
    this.expect("new", "start")
    const name = limit(shop.name, LIMITS.text, "name", "shop", this.logger)
    const company = limit(shop.company, LIMITS.text, "company", "shop", this.logger)

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`
    xml += `<yml_catalog date="${formatCatalogDate(shop.date)}">\n`
    xml += `  <shop>\n`
    xml += element("name", name, "    ")
    if (company) {
      xml += element("company", company, "    ")
    }
    this.state_ = "shop"
    await this.write(xml)
  }

  async writeCategories(categories: IcmlCategory[]): Promise<void> {
    this.expect("shop", "writeCategories")

    const valid: IcmlCategory[] = []
    for (const category of categories) {
      const clean = sanitizeCategory(category, this.logger)
      if (!clean) {
        continue
      }
      if (this.categoryIds_.has(clean.id)) {
        this.logger.warn(`IcmlWriter: category ${clean.id} is repeated, skipped`)
        continue
      }
      this.categoryIds_.add(clean.id)
      valid.push(clean)
    }

    await this.write(`    <categories>\n`)
    for (const category of orderCategories(valid, this.logger)) {
      await this.write(
        `      <category${attribute("id", category.id)}${attribute(
          "parentId",
          category.parentId ?? undefined
        )}>${escapeXml(category.name)}</category>\n`
      )
    }
    await this.write(`    </categories>\n`)
    await this.write(`    <offers>\n`)
    this.state_ = "offers"
  }

  async writeOffers(offers: IcmlOffer[]): Promise<void> {
    if (this.state_ === "shop") {
      await this.writeCategories([])
    }
    this.expect("offers", "writeOffers")

    for (const offer of offers) {
      const clean = sanitizeOffer(offer, this.logger, this.categoryIds_)
      if (!clean) {
        this.offersSkipped_++
        continue
      }
      if (this.offerIds_.has(clean.id)) {
        this.logger.warn(
          `IcmlWriter: offer ${clean.id} is repeated, the later one skipped`
        )
        this.offersSkipped_++
        continue
      }
      this.offerIds_.add(clean.id)
      await this.write(serializeOffer(clean))
      this.offersWritten_++
    }
  }

  /**
   * Closes the document and the stream, and resolves once the stream has
   * flushed everything.
   */
  async end(): Promise<void> {
    if (this.state_ === "shop") {
      await this.writeCategories([])
    }
    this.expect("offers", "end")
    await this.write(`    </offers>\n  </shop>\n</yml_catalog>\n`)
    this.state_ = "ended"

    const finished = this.waitFor("finish")
    this.out.end()
    await finished
  }
}
