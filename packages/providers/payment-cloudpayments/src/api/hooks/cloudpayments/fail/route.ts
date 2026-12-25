import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { handleLogOnly } from "../../../../lib/notification-handler"
import { notificationInput } from "../notification-input"

/** Fail: the payment was declined. Logged only. */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { status, code } = await handleLogOnly(req.scope, "fail", notificationInput(req))
  res.status(status).json({ code })
}
