import {
  defineEvents,
  getEventLogger,
  packageInfo,
  registerEventSource,
  type ContainerLike,
  type EventAttributeDef,
  type EventLogger,
} from "@gorgo/event-logger"
import en from "./event-log-i18n/en.json"
import ru from "./event-log-i18n/ru.json"

/**
 * Events of the Yandex YML feed in the journal, under the source `plugin:@gorgo/medusa-feed-yandex`.
 *
 * Every generation of one feed file is a run, `feed.export`: `feed.export.started` when it begins,
 * `feed.export.finished` with the counts, or with the error when it fails. What the feed carries
 * but a marketplace will reject is a `warn` inside the run, which marks it `partial`. Every event
 * carries `feed_id`, a facet, so the history of one feed is one filter away.
 *
 * Product data and the file's contents stay out of the journal.
 */

const K = "feedYandex.eventLog"
const event = (id: string) => ({ label: `${K}.events.${id}.label`, message: `${K}.events.${id}.message` })
const label = (key: string) => `${K}.attributes.${key}`

const feedId = { type: "code", label: label("feed_id"), facet: true } as const satisfies EventAttributeDef
const feedTitle = { type: "text", label: label("feed_title") } as const satisfies EventAttributeDef
const categories = { type: "count", label: label("categories") } as const satisfies EventAttributeDef

export const feedYandexEvents = defineEvents({
  "feed.export.started": {
    ...event("exportStarted"),
    attributes: {
      feed_id: feedId,
      feed_title: feedTitle,
      file_name: { type: "code", label: label("file_name") },
      categories,
    },
  },
  "feed.export.finished": {
    ...event("exportFinished"),
    attributes: {
      feed_id: feedId,
      offers: { type: "count", label: label("offers") },
      products: { type: "count", label: label("products") },
      categories,
      bytes: { type: "bytes", label: label("bytes") },
      file_url: { type: "url", label: label("file_url") },
      problems: { type: "count", label: label("problems") },
      error: { type: "text", label: label("error") },
    },
  },
  "feed.category_empty": {
    ...event("categoryEmpty"),
    level: "warn",
    attributes: {
      feed_id: feedId,
      category_id: { type: "entity", entity: "category", label: label("category_id") },
      category_name: { type: "text", label: label("category_name") },
    },
  },
  "feed.offer_duplicated": {
    ...event("offerDuplicated"),
    level: "warn",
    attributes: {
      feed_id: feedId,
      product_id: { type: "entity", entity: "product", label: label("product_id") },
      category_ids: { type: "list", of: "code", label: label("category_ids") },
    },
  },
  "feed.offers_without_price": {
    ...event("offersWithoutPrice"),
    level: "warn",
    attributes: {
      feed_id: feedId,
      currency: { type: "code", label: label("currency") },
      products: { type: "count", label: label("products") },
      product_ids: { type: "list", of: "code", label: label("product_ids") },
    },
  },
  "feed.currency_unsupported": {
    ...event("currencyUnsupported"),
    level: "warn",
    attributes: {
      feed_id: feedId,
      currencies: { type: "list", of: "code", label: label("currencies") },
    },
  },
  "feed.empty": {
    ...event("feedEmpty"),
    level: "warn",
    attributes: { feed_id: feedId, feed_title: feedTitle, categories },
  },
  "feed.not_found": {
    ...event("feedNotFound"),
    level: "warn",
    attributes: { feed_id: feedId },
  },
})

export type FeedYandexEvents = typeof feedYandexEvents

/**
 * Texts of the catalog in en and ru. Admin loads them into its i18n; the journal hands them to
 * readers outside Admin, such as Gorgo's cloud.
 */
export const feedYandexTranslations = { en, ru }

const PACKAGE = packageInfo(__dirname)
const PACKAGE_NAME = PACKAGE?.name ?? "@gorgo/medusa-feed-yandex"
const LABEL = `${K}.source`

/**
 * Declares the source and its catalog once, when the package loads. The writers below carry no
 * catalog, so that a writer taken per feed per minute does not hand it to the journal every time.
 */
export function registerFeedYandexEvents(): void {
  registerEventSource({
    plugin: PACKAGE_NAME,
    label: LABEL,
    events: feedYandexEvents,
    translations: feedYandexTranslations,
    package: PACKAGE,
  })
}

/**
 * A writer of the feed's events. One per feed being generated: feeds are generated in parallel,
 * and a writer holds one run at a time.
 */
export function getFeedLogger(container: ContainerLike): EventLogger<FeedYandexEvents> {
  return getEventLogger<FeedYandexEvents>(container, { plugin: PACKAGE_NAME, prefix: "[Yandex Feed]" })
}
