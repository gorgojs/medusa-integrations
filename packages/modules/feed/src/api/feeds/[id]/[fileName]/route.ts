import { pipeline } from "stream"
import { createGunzip } from "zlib"

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework"
import type { IFileModuleService, Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { servedFile } from "../../../../lib/file"
import type { FeedDTO } from "../../../../types/feed"
import { errorMessage } from "../../../../utils/error-message"
import { resolveFeedService } from "../../../../utils/feed-service"

/** A header holds ASCII only, so any other name goes into `filename*`. */
const contentDisposition = (name: string): string => {
  if (/^[\w.-]+$/.test(name)) {
    return `inline; filename="${name}"`
  }
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  )
  const extension = name.slice(name.lastIndexOf("."))
  return `inline; filename="feed${extension}"; filename*=UTF-8''${encoded}`
}

/**
 * The public link a marketplace or a CRM downloads the feed from. The file is
 * streamed from the File module and never held whole in memory.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id, fileName } = req.params
  const service = resolveFeedService(req.scope)
  const logger = req.scope.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

  const [feed] = (await service.listFeeds(
    { id },
    {
      select: ["id", "provider_id", "integration_id", "file_name", "file_key"],
      take: 1,
    }
  )) as FeedDTO[]
  const file = servedFile(feed, feed && service.findFeedRegistration(feed))

  if (!file || fileName !== file.name) {
    res.status(404).json({ message: "Feed file not found" })
    return
  }

  const files = req.scope.resolve<IFileModuleService>(Modules.FILE)
  let stream: NodeJS.ReadableStream
  try {
    stream = await files.getDownloadStream(file.key)
  } catch (error) {
    logger.error(
      `feed file route: feed ${id}: could not open ${file.key}: ${errorMessage(error)}`
    )
    res.status(500).json({ message: "Could not read the feed file" })
    return
  }

  res.setHeader("Content-Type", `${file.mimeType}; charset=utf-8`)
  res.setHeader("Content-Disposition", contentDisposition(file.name))

  // `pipeline` destroys the response on a stream error, so the client sees a
  // broken download and not a complete-looking truncated file, and destroys
  // the stream when the client goes away.
  const done = (error: NodeJS.ErrnoException | null) => {
    if (!error) {
      return
    }
    if (error.code === "ERR_STREAM_PREMATURE_CLOSE") {
      logger.debug(`feed file route: feed ${id}: the client closed the connection early`)
      return
    }
    logger.error(
      `feed file route: feed ${id}: streaming ${file.key} failed: ${errorMessage(error)}`
    )
  }
  if (file.gzipped) {
    pipeline(stream, createGunzip(), res, done)
  } else {
    pipeline(stream, res, done)
  }
}
