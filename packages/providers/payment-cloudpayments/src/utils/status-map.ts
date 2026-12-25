import { Logger } from "@medusajs/framework/types"
import { PaymentActions, PaymentSessionStatus } from "@medusajs/framework/utils"
import { CLOUDPAYMENTS_STATUSES, CloudPaymentsStatus } from "../types/cloudpayments"

const SESSION_STATUSES: Record<CloudPaymentsStatus, PaymentSessionStatus> = {
  // the buyer is on the 3-D Secure page
  AwaitingAuthentication: PaymentSessionStatus.PENDING,
  Authorized: PaymentSessionStatus.AUTHORIZED,
  Completed: PaymentSessionStatus.CAPTURED,
  Cancelled: PaymentSessionStatus.CANCELED,
  Declined: PaymentSessionStatus.ERROR,
}

export function isKnownStatus(status: unknown): status is CloudPaymentsStatus {
  return typeof status === "string" && (CLOUDPAYMENTS_STATUSES as readonly string[]).includes(status)
}

/** The Medusa session status for a CloudPayments transaction status. An unknown one waits as `pending`. */
export function sessionStatusFor(status: string | null | undefined, logger?: Logger): PaymentSessionStatus {
  if (isKnownStatus(status)) {
    return SESSION_STATUSES[status]
  }
  if (status) {
    logger?.warn(`CloudPayments: unknown transaction status "${status}", treating the payment as pending`)
  }
  return PaymentSessionStatus.PENDING
}

/**
 * The webhook action for a Pay or Confirm notification. The status decides: Confirm carries no
 * `OperationType` at all (D, Confirm), so a rule on it would leave a hold confirmed in the dashboard
 * uncaptured. An `OperationType` other than `Payment` (a refund, a payout) is not a payment.
 */
export function webhookActionFor(fields: { Status?: unknown; OperationType?: unknown }): PaymentActions {
  const operation = fields.OperationType
  if (operation !== undefined && operation !== null && operation !== "" && operation !== "Payment") {
    return PaymentActions.NOT_SUPPORTED
  }
  if (fields.Status === "Completed") {
    return PaymentActions.SUCCESSFUL
  }
  if (fields.Status === "Authorized") {
    return PaymentActions.AUTHORIZED
  }
  return PaymentActions.NOT_SUPPORTED
}
