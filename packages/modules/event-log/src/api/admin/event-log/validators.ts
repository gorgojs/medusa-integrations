import { z } from "@medusajs/deps/zod"

const LOG_LEVELS = ["debug", "info", "warn", "error"] as const

/** One value or several: `?level=warn&level=error` arrives as an array. */
const oneOrMany = <T extends z.ZodTypeAny>(item: T) =>
  z.union([item, z.array(item).max(50)]).transform((v) => (Array.isArray(v) ? v : [v]))

/** A numeric range on a facet attribute: `attr[problems][gt]=0`. */
const attributeRange = z
  .object({
    gt: z.coerce.number().finite().optional(),
    gte: z.coerce.number().finite().optional(),
    lt: z.coerce.number().finite().optional(),
    lte: z.coerce.number().finite().optional(),
  })
  .strict()

/** Exact value or any of several: `attr[reason]=interrupted`, `attr[reason][0]=a&attr[reason][1]=b`. */
const attributeValues = z.union([z.string().max(200), z.array(z.string().max(200)).max(50)])

const id = z.string().min(1).max(200)

export type AdminGetEventLogParamsType = z.infer<typeof AdminGetEventLogParams>
export const AdminGetEventLogParams = z.object({
  /** `integration:1c`, `plugin:@acme/medusa-acme`, `app`. */
  source: oneOrMany(id).optional(),
  level: oneOrMany(z.enum(LOG_LEVELS)).optional(),
  event: oneOrMany(id).optional(),
  run_id: id.optional(),
  /** One instance of a source with several; empty for the events written without one. */
  instance: z.string().max(200).optional(),
  /** Only the events that close a run (`*.finished`). */
  finished: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  q: z.string().max(200).optional(),
  /**
   * `order:<id>`: the history of an order, the events of the order and of everything tied to it (its
   * cart, payment sessions, payments, fulfillments, returns), whatever key each writer used.
   */
  related: z.string().regex(/^order:[A-Za-z0-9_]{1,100}$/).optional(),
  /** Filters on attributes the catalogs declare as `facet`; any other key is rejected by the route. */
  attr: z.record(z.string().regex(/^[a-z][a-z0-9_]*$/), z.union([attributeRange, attributeValues])).optional(),
  start: z.string().datetime({ offset: true }).optional(),
  end: z.string().datetime({ offset: true }).optional(),
  /** A storage other than the default one. */
  storage: id.optional(),
  cursor: z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/).optional(),
  /** `time`, `source`, `level` or `event`, `-` in front for descending. Newest first without it. */
  order: z.string().regex(/^-?(time|source|level|event)$/).optional(),
  /** Events to skip. Used instead of `cursor` when sorted or opened at a page. */
  offset: z.coerce.number().int().min(0).max(100_000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export type AdminGetEventLogEventParamsType = z.infer<typeof AdminGetEventLogEventParams>
export const AdminGetEventLogEventParams = z.object({
  storage: id.optional(),
})
