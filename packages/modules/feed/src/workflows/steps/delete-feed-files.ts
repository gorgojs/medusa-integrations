import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { deleteFeedFiles } from "../../lib/delete-files"

/** Deletes feed files from the File Module. A file that cannot be deleted is logged and left. */
export const deleteFeedFilesStep = createStep(
  { name: "feed-delete-files-step", noCompensation: true },
  async (fileKeys: string[], { container }) =>
    new StepResponse(await deleteFeedFiles(container, fileKeys)),
  async () => {}
)
