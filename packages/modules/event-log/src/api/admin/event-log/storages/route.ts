import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { AdminLogStoragesResponse } from "../../../../types/http"
import { eventLogService } from "../_helpers"

/** Where the journal goes: each storage, whether it is the default, and how its queue is doing. */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse<AdminLogStoragesResponse>) => {
  const service = eventLogService(req)
  res.json({ storages: service.listStorages(), unstored: service.unstoredCount() })
}
