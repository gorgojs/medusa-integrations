import { pipeline } from "stream"

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework"
import type { IFileModuleService, Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { RETAILCRM_FEED_MODULE } from "../../../../modules/retailcrm-feed"
import type RetailcrmFeedModuleService from "../../../../modules/retailcrm-feed/service"
import type { RetailcrmFeedDTO } from "../../../../types/feed"
import { errorMessage } from "../../../../utils/error-message"

const FILE_EXTENSION = ".xml"

/**
 * The public link RetailCRM downloads the feed from. The file is streamed
 * from the File module and never held whole in memory.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id, fileName } = req.params
  const service = req.scope.resolve<RetailcrmFeedModuleService>(
    RETAILCRM_FEED_MODULE
  )
  const logger = req.scope.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

  const [feed] = (await service.listRetailcrmFeeds(
    { id },
    { select: ["id", "file_name", "file_key"], take: 1 }
  )) as Pick<RetailcrmFeedDTO, "id" | "file_name" | "file_key">[]

  if (!feed?.file_key || fileName !== `${feed.file_name}${FILE_EXTENSION}`) {
    res.status(404).json({ message: "Feed file not found" })
    return
  }

  const files = req.scope.resolve<IFileModuleService>(Modules.FILE)
  let stream: NodeJS.ReadableStream
  try {
    stream = await files.getDownloadStream(feed.file_key)
  } catch (error) {
    logger.error(
      `retailcrm-feed file route: feed ${id}: could not open ${feed.file_key}: ${errorMessage(error)}`
    )
    res.status(500).json({ message: "Could not read the feed file" })
    return
  }

  res.setHeader("Content-Type", "application/xml; charset=utf-8")
  res.setHeader("Content-Disposition", `inline; filename="${fileName}"`)

  // `pipeline` destroys the response on a stream error, so the client sees a
  // broken download and not a complete-looking truncated file, and destroys
  // the stream when the client goes away.
  pipeline(stream, res, (error) => {
    if (!error) {
      return
    }
    if ((error as NodeJS.ErrnoException).code === "ERR_STREAM_PREMATURE_CLOSE") {
      logger.debug(
        `retailcrm-feed file route: feed ${id}: the client closed the connection early`
      )
      return
    }
    logger.error(
      `retailcrm-feed file route: feed ${id}: streaming ${feed.file_key} failed: ${errorMessage(error)}`
    )
  })
}
