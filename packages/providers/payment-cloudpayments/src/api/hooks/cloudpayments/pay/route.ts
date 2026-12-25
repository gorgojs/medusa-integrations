import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { handlePayment } from "../../../../lib/notification-handler"
import { notificationInput } from "../notification-input"

/** Pay: the payment went through, charged or authorized. */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { status, code } = await handlePayment(req.scope, "pay", notificationInput(req))
  res.status(status).json({ code })
}
