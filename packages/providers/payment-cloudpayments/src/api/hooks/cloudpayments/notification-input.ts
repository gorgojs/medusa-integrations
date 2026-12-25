import type { MedusaRequest } from "@medusajs/framework/http"
import type { NotificationInput } from "../../../lib/notification-handler"
import type { CloudPaymentsNotification } from "../../../types/cloudpayments"

/** The parsed body, the raw body `preserveRawBody` kept and the headers of a notification. */
export function notificationInput(req: MedusaRequest): NotificationInput {
  return {
    fields: (req.body ?? {}) as CloudPaymentsNotification,
    rawBody: (req as MedusaRequest & { rawBody?: Buffer }).rawBody,
    headers: req.headers,
  }
}
