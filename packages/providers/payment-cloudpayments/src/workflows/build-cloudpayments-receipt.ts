import { BigNumberInput } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { createHook, createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { CustomerReceipt } from "../types/cloudpayments"
import { toAmountString } from "../utils/amounts"
import { receiptAmountsTotal, receiptItemsTotal, receiptMatches } from "../utils/receipt"
import type { CloudPaymentsCart } from "./get-cloudpayments-cart"

export const buildCloudPaymentsReceiptWorkflowId = "cloudpayments-build-receipt"

/** What the receipt is for: the payment, a refund, or the settlement receipt after shipping. */
export type CloudPaymentsReceiptPurpose = "payment" | "refund" | "post_sale"

export type BuildCloudPaymentsReceiptInput = {
  purpose: CloudPaymentsReceiptPurpose
  /** The cart, for a payment receipt. */
  cart: CloudPaymentsCart | null
  /** The Medusa ids around the receipt: the session, the payment, the order. */
  ids: { session_id?: string | null; payment_id?: string | null; order_id?: string | null }
  /** The receipt as the provider built it. */
  receipt: CustomerReceipt
  /** The amount of the operation, in major units. */
  amount: BigNumberInput
}

export type SetReceiptResult = { receipt: CustomerReceipt }

const HOOK = "buildCloudPaymentsReceiptWorkflow.hooks.setReceipt"

/**
 * `resultValidator` of `setReceipt`: a receipt with lines whose sum equals its `amounts`. The sum
 * against the operation amount is checked after the hook, where the amount is known.
 */
export const receiptResultGuard = {
  parse(value: unknown): SetReceiptResult {
    const receipt = value && typeof value === "object" ? (value as Record<string, unknown>).receipt : undefined
    if (!receipt || typeof receipt !== "object" || !Array.isArray((receipt as CustomerReceipt).items) || !(receipt as CustomerReceipt).items.length) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `${HOOK} handler must return new StepResponse({ receipt }) with receipt.items`)
    }
    const typed = receipt as CustomerReceipt
    if (!typed.amounts || typeof typed.amounts !== "object") {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `${HOOK} handler returned a receipt without amounts`)
    }
    try {
      if (receiptItemsTotal(typed) !== receiptAmountsTotal(typed)) {
        throw new Error("mismatch")
      }
    } catch {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `${HOOK} handler returned a receipt whose lines do not add up to its amounts`)
    }
    return value as SetReceiptResult
  },
}

/** The receipt to send, failing when it does not add up to the operation to the kopeck. */
export function finalizeReceipt(input: BuildCloudPaymentsReceiptInput, result: SetReceiptResult | undefined): CustomerReceipt {
  const receipt = result?.receipt ?? input.receipt
  if (!receiptMatches(receipt, input.amount)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `CloudPayments ${input.purpose} receipt does not add up to ${toAmountString(input.amount)}`
    )
  }
  return receipt
}

/**
 * Runs before a receipt goes to CloudKassir: with the widget parameters, with `confirm` and
 * `refund`, and with the settlement receipt after shipping.
 *
 * @property hooks.setReceipt - Gets `purpose` (`payment`, `refund` or `post_sale`), the `cart` for a
 * payment, the Medusa `ids`, the `receipt` and the operation `amount`. Return
 * `new StepResponse({ receipt })` to send another receipt: other VAT codes, `method` or `object`
 * signs, marking codes. Its lines must add up to the amount to the kopeck.
 */
export const buildCloudPaymentsReceiptWorkflow = createWorkflow(
  buildCloudPaymentsReceiptWorkflowId,
  (input: BuildCloudPaymentsReceiptInput) => {
    const setReceipt = createHook<"setReceipt", BuildCloudPaymentsReceiptInput, SetReceiptResult>("setReceipt", input, {
      resultValidator: receiptResultGuard,
    })
    const receipt = transform({ input, result: setReceipt.getResult() }, ({ input, result }) =>
      finalizeReceipt(input, result)
    )
    return new WorkflowResponse(receipt, { hooks: [setReceipt] })
  }
)
