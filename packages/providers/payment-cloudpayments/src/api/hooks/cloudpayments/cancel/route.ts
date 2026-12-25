import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { handleLogOnly } from "../../../../lib/notification-handler"
import { notificationInput } from "../notification-input"

/** Cancel: an authorization was voided. Logged only. */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { status, code } = await handleLogOnly(req.scope, "cancel", notificationInput(req))
  res.status(status).json({ code })
}
