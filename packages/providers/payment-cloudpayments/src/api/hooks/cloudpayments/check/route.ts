import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { handleCheck } from "../../../../lib/notification-handler"
import { notificationInput } from "../notification-input"

/** Check: CloudPayments asks whether to accept the payment before charging it. */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { status, code } = await handleCheck(req.scope, notificationInput(req))
  res.status(status).json({ code })
}
