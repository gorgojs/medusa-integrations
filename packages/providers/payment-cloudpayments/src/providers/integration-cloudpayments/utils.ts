import type { OptionValidateContext } from "@gorgo/medusa-integration"
import { RECEIPT_METHODS, RECEIPT_OBJECTS, TaxationKey } from "../../types/cloudpayments"
import { VAT_SETTINGS } from "../../utils/receipt"

export { RECEIPT_METHODS, RECEIPT_OBJECTS, VAT_SETTINGS }

export const TAXATION_KEYS: readonly TaxationKey[] = ["osn", "usn_income", "usn_income_outcome", "esn", "patent"]

export const RECEIPT_MODES = ["single", "prepayment"] as const

export const POST_SALE_RECEIPT_EVENTS = ["delivery", "shipment"] as const

function labelsOf<V extends string | number>(values: readonly V[], prefix: string): Record<V, string> {
  return Object.fromEntries(values.map((value) => [value, `${prefix}.${value}`])) as Record<V, string>
}

export const VAT_LABELS = labelsOf(VAT_SETTINGS, "cloudpayments.vat")
export const TAXATION_LABELS = labelsOf(TAXATION_KEYS, "cloudpayments.taxation")
export const ITEM_METHOD_LABELS = labelsOf(RECEIPT_METHODS, "cloudpayments.itemMethods")
export const ITEM_OBJECT_LABELS = labelsOf(RECEIPT_OBJECTS, "cloudpayments.itemObjects")
export const RECEIPT_MODE_LABELS = labelsOf(RECEIPT_MODES, "cloudpayments.receiptModes")
export const POST_SALE_RECEIPT_LABELS = labelsOf(POST_SALE_RECEIPT_EVENTS, "cloudpayments.postSaleReceiptEvents")

/** An INN is 10 digits for a company, 12 for a sole proprietor. */
const INN_PATTERN = /^(\d{10}|\d{12})$/

/** A key copied from the dashboard with a space around it fails authorization. */
export const noOuterSpaces = (value: string | undefined, ctx: OptionValidateContext) => {
  if (value !== undefined && value !== value.trim()) {
    ctx.addIssue({ message: "Remove the spaces at the start and the end" })
  }
}

/*
 * The cross-field rules live on the options, not on the descriptor: an option's `validate` runs
 * both when its section is saved and at full validation.
 */

export const requiredWhenReceipt = (value: string | undefined, ctx: OptionValidateContext) => {
  if (ctx.options.useReceipt && !value) {
    ctx.addIssue({ message: "Required when receipts are enabled" })
  }
}

export const validInn = (value: string | undefined, ctx: OptionValidateContext) => {
  if (value) {
    if (!INN_PATTERN.test(value)) {
      ctx.addIssue({ message: "The INN is 10 or 12 digits" })
    }
    return
  }
  if (ctx.options.useReceipt && ctx.options.receiptMode === "prepayment") {
    ctx.addIssue({ message: "Required for the full settlement receipt" })
  }
}
