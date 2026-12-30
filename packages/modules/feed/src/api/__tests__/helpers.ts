import { Readable, Writable } from "stream"

import { asValue } from "@medusajs/framework/awilix"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

import { makeContainer } from "../../workflows/__tests__/fakes"

export type ApiDeps = ReturnType<typeof makeApiContainer>

const matchesValue = (value: unknown, filter: any): boolean => {
  if (filter && typeof filter === "object" && !Array.isArray(filter)) {
    if (filter.$in) return filter.$in.includes(value)
    if (filter.$nin) return !filter.$nin.includes(value)
  }
  return Array.isArray(filter) ? filter.includes(value) : value === filter
}

const matches = (row: any, filters: Record<string, any> = {}): boolean =>
  Object.entries(filters).every(([key, filter]) =>
    key === "$or"
      ? filter.some((branch: any) => matches(row, branch))
      : key === "$and"
        ? filter.every((branch: any) => matches(row, branch))
        : matchesValue(row[key], filter)
  )

const pick = (record: Record<string, unknown>, fields?: string[]) =>
  fields?.length && !fields.includes("*")
    ? Object.fromEntries(fields.map((field) => [field, record[field]]))
    : record

/**
 * The workflow container of the other specs, with the query graph also
 * serving the `feed` entity from the fake feed service.
 */
export function makeApiContainer(options: Parameters<typeof makeContainer>[0] = {}) {
  const deps = makeContainer(options)
  const catalogGraph = deps.query.graph

  const graph = jest.fn(
    async (
      config: {
        entity: string
        fields?: string[]
        filters?: Record<string, unknown>
        pagination?: { skip?: number; take?: number; order?: unknown }
      },
      queryOptions?: { throwIfKeyNotFound?: boolean }
    ) => {
      if (config.entity !== "feed") {
        return catalogGraph(config)
      }
      const rows = [...deps.feedService.feeds.values()]
        .filter((feed) => !feed.deleted_at)
        .filter((feed) => matches(feed, config.filters))
        .sort((a, b) => a.id.localeCompare(b.id))
      if (queryOptions?.throwIfKeyNotFound && config.filters?.id && !rows.length) {
        throw new MedusaError(
          MedusaError.Types.NOT_FOUND,
          `feed id not found: ${config.filters.id}`
        )
      }
      const skip = config.pagination?.skip ?? 0
      const take = config.pagination?.take ?? rows.length
      return {
        data: rows
          .slice(skip, skip + take)
          .map((row) => pick(row as unknown as Record<string, unknown>, config.fields)),
        metadata: { count: rows.length, take, skip },
      }
    }
  )

  deps.container.register({
    [ContainerRegistrationKeys.QUERY]: asValue({ graph }),
  })

  return { ...deps, feedGraph: graph }
}

export function makeRequest(
  container: unknown,
  extra: Record<string, unknown> = {}
) {
  return { scope: container, params: {}, ...extra } as any
}

/** A response of the admin routes: records `status` and `json`. */
export function makeResponse() {
  const res = {
    status: jest.fn(),
    json: jest.fn(),
  }
  res.status.mockReturnValue(res)
  return res
}

/** A response of the public route: a real writable that collects the body. */
export function makeStreamResponse() {
  const chunks: Buffer[] = []
  const writable = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk))
      callback()
    },
  })
  const res = Object.assign(writable, {
    setHeader: jest.fn(),
    status: jest.fn(),
    json: jest.fn(),
    body: () => Buffer.concat(chunks).toString("utf-8"),
  })
  res.status.mockReturnValue(res)
  return res
}

/** A download stream that yields the chunks, then fails with `error` when given. */
export function makeDownloadStream(chunks: string[], error?: Error) {
  let index = 0
  return new Readable({
    read() {
      if (index < chunks.length) {
        this.push(chunks[index++])
      } else if (error) {
        this.destroy(error)
      } else {
        this.push(null)
      }
    },
  })
}

export const finished = (res: Writable) =>
  new Promise<void>((resolve) => {
    res.once("close", () => resolve())
  })
