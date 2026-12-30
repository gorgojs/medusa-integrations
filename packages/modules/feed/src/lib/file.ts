import type { FeedRegistration } from "../modules/feed/utils"
import type { FeedDTO } from "../types/feed"

/** What feed-yandex 0.4.0 wrote; also for a feed whose format left the config. */
const DEFAULT_FILE = { extension: "xml", mimeType: "application/xml" }

/** feed-yandex 0.4.0 stored gzipped files, and the key was taken from a URL. */
export const isLegacyGzipKey = (key: string): boolean => key.endsWith(".gz")

/** The key the File Module knows the file by. */
export const toFileKey = (stored: string): string => {
  if (!isLegacyGzipKey(stored)) {
    return stored
  }
  try {
    return decodeURIComponent(stored)
  } catch {
    return stored
  }
}

type FeedFile = Pick<FeedDTO, "id" | "file_name" | "file_key">

/** The name and type the feed's current file is served with; `null` without a file. */
export const servedFile = (
  feed: FeedFile | undefined,
  registration: FeedRegistration | undefined
) => {
  if (!feed?.file_key || !feed.file_name) {
    return null
  }
  const format = registration?.provider.descriptor.file
  const gzipped = isLegacyGzipKey(feed.file_key) && !format?.extension.endsWith("gz")
  const { extension, mimeType } = gzipped ? DEFAULT_FILE : (format ?? DEFAULT_FILE)
  return {
    key: toFileKey(feed.file_key),
    /** The stored file has to be unpacked on the way out. */
    gzipped,
    name: `${feed.file_name}.${extension}`,
    mimeType,
  }
}

/** The path of the public link, or `null` while there is nothing to download. */
export const publicFeedPath = (
  feed: FeedFile,
  registration: FeedRegistration | undefined
): string | null => {
  const file = servedFile(feed, registration)
  return file && `/feeds/${feed.id}/${encodeURIComponent(file.name)}`
}
