import type { Writable } from "stream"

import type { Logger } from "@medusajs/framework/types"

import type { CatalogCategory, CatalogPage, CatalogSelection } from "./catalog"
import type { FeedOptionDef } from "./option"

export type FeedSection = {
  id: string
  /** Translation key. */
  title: string
  /** Ids of the options shown in the section, in order. */
  options: readonly string[]
  column?: "main" | "side"
}

/** What a feed format is called, what file it writes and what can be set up in it. */
export type FeedDescriptor = {
  /** Translation key. */
  displayName: string
  description?: string
  icon?: string
  file: { extension: string; mimeType: string }
  options: Record<string, FeedOptionDef>
  sections: readonly FeedSection[]
}

export type FeedContext<Settings> = {
  feed: { id: string; title: string | null; file_name: string }
  settings: Settings
  logger: Logger
}

/** Writes one file. The module calls `start`, `writeItems` per page, then `end`. */
export type FeedWriter<Item> = {
  start(input: { categories: CatalogCategory[]; date: Date }): Promise<void>
  writeItems(items: Item[]): Promise<{ written: number; skipped: number }>
  /** Closes the file and resolves once the stream has flushed it. */
  end(): Promise<void>
}

/**
 * A feed format. A package ships a subclass and registers it with
 * `ModuleProvider(FEED_MODULE, { services: [MyFeedProvider] })`. The module
 * reads the catalog and stores the file, so a provider never touches the database.
 */
export abstract class AbstractFeedProvider<
  Settings = Record<string, unknown>,
  Item = unknown,
> {
  /** The name of the format. It is stored with each feed, so it must not change. */
  static identifier: string

  protected readonly logger_: Logger
  protected readonly options_: Record<string, unknown>

  /** Checks the options of a registration at start; throw to refuse them. */
  static validateOptions?(options: Record<string, unknown>): void

  constructor(deps: { logger: Logger }, options: Record<string, unknown> = {}) {
    this.logger_ = deps.logger
    this.options_ = options
  }

  abstract get descriptor(): FeedDescriptor

  abstract getSelection(settings: Settings): CatalogSelection

  /** The items of one page of products. */
  abstract buildItems(page: CatalogPage, ctx: FeedContext<Settings>): Item[]

  abstract createWriter(out: Writable, ctx: FeedContext<Settings>): FeedWriter<Item>

  /** Checks what the store's `setItems` hook returned; throw to stop the generation. */
  validateItems?(items: unknown[]): Item[]
}
