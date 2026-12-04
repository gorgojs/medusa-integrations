import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { AdminLogStorageTestResponse } from "../../../../../../types/http"
import { eventLogService } from "../../../_helpers"

/**
 * Checks a storage: it answers, a test event is written straight to it, and the event is found
 * again. Takes up to ten seconds while the storage makes the event searchable. Not `…/test`:
 * `medusa plugin:build` leaves out every directory named `test`.
 */
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse<AdminLogStorageTestResponse>) => {
  const result = await eventLogService(req).testStorage(req.params.id)
  res.json({ ok: result.ok, detail: result.detail ?? null, event_id: result.event_id ?? null, steps: result.steps })
}
