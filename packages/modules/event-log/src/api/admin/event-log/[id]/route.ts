import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import type { AdminLogResponse } from "../../../../types/http"
import { eventLogService, unavailableState } from "../_helpers"
import type { AdminGetEventLogEventParamsType } from "../validators"

/** One event with all its attributes, by its id. */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse<AdminLogResponse>) => {
  const params = (req.validatedQuery ?? {}) as AdminGetEventLogEventParamsType
  let event
  try {
    event = await eventLogService(req).get(req.params.id, params.storage)
  } catch (error) {
    const state = unavailableState(error)
    if (!state) throw error
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `The journal storage is ${state}: ${(error as Error).message}`)
  }
  if (!event) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Log event "${req.params.id}" was not found`)
  }
  res.json({ event })
}
