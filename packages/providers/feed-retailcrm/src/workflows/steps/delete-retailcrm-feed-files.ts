import type { IFileModuleService, Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { errorMessage } from "../../utils/error-message"

/**
 * Deletes feed files from the File module. A file that cannot be deleted is
 * logged and left: a stray file costs less than rolling back a generated
 * feed or a deleted one because of it.
 */
export const deleteRetailcrmFeedFilesStep = createStep(
  { name: "retailcrm-feed-delete-files-step", noCompensation: true },
  async (fileKeys: string[], { container }) => {
    const keys = Array.from(new Set(fileKeys.filter(Boolean)))
    if (!keys.length) {
      return new StepResponse([] as string[])
    }
    const files = container.resolve<IFileModuleService>(Modules.FILE)
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    try {
      await files.deleteFiles(keys)
    } catch (error) {
      logger.warn(
        `retailcrm-feed-delete-files-step: could not delete ${keys.join(", ")}: ${errorMessage(error)}`
      )
      return new StepResponse([] as string[])
    }
    return new StepResponse(keys)
  },
  async () => {}
)
