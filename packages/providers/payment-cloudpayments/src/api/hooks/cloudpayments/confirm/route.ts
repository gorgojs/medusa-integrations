import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { handlePayment } from "../../../../lib/notification-handler"
import { notificationInput } from "../notification-input"

/** Confirm: an authorized payment was captured, also from the dashboard. */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { status, code } = await handlePayment(req.scope, "confirm", notificationInput(req))
  res.status(status).json({ code })
}
