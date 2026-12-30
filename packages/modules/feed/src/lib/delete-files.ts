import type { IFileModuleService, Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { errorMessage } from "../utils/error-message"
import { toFileKey } from "./file"

/**
 * Deletes feed files from the File Module and returns the deleted keys. Never
 * throws: a stray file costs less than losing a generated feed because of it.
 */
export const deleteFeedFiles = async (
  container: Pick<MedusaContainer, "resolve">,
  fileKeys: (string | null | undefined)[]
): Promise<string[]> => {
  const keys = Array.from(new Set(fileKeys.flatMap((key) => (key ? [toFileKey(key)] : []))))
  if (!keys.length) {
    return []
  }
  try {
    await container.resolve<IFileModuleService>(Modules.FILE).deleteFiles(keys)
    return keys
  } catch (error) {
    container
      .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      .warn(`[feed] Could not delete ${keys.join(", ")}: ${errorMessage(error)}`)
    return []
  }
}
