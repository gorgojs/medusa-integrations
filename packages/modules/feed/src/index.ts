export { FEED_MODULE } from "./modules/feed"
export {
  DEFAULT_INSTANCE_ID,
  feedProviderKey,
  type FeedRegistration,
} from "./modules/feed/utils"

// For authors of feed formats
export { AbstractFeedProvider } from "./types/provider"
export type { FeedContext, FeedDescriptor, FeedSection, FeedWriter } from "./types/provider"
export type * from "./types/option"
export type * from "./types/catalog"
export type { FeedDTO, FeedRunResult } from "./types/feed"
export { parseFeedSettings } from "./lib/descriptor/schema"
export {
  linkedFeedOptions,
  linkedFeedSection,
  toIntegrationDescriptor,
} from "./lib/descriptor/linked"
