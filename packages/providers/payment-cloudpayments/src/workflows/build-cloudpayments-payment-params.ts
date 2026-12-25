import { MedusaError } from "@medusajs/framework/utils"
import { createHook, createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { CLOUDPAYMENTS_PAYMENT_METHODS, CloudPaymentsPaymentMethod, WidgetParams } from "../types/cloudpayments"
import type { CloudPaymentsCart } from "./get-cloudpayments-cart"

export const buildCloudPaymentsPaymentParamsWorkflowId = "cloudpayments-build-payment-params"

export type BuildCloudPaymentsPaymentParamsInput = {
  /** The cart being paid for, `null` for a collection with no cart. */
  cart: CloudPaymentsCart | null
  /** The parameters of `widget.start` as the provider built them. */
  params: WidgetParams
}

/**
 * What a `setPaymentParams` handler may change. The amount, the currency, `externalId`,
 * `publicTerminalId` and `paymentSchema` are not here: the amount is checked against the session
 * in Check, in Pay and in `authorizePayment`, and the session id ties the payment to Medusa.
 */
export type SetPaymentParamsResult = {
  description?: string
  restrictedPaymentMethods?: CloudPaymentsPaymentMethod[]
  receiptEmail?: string
  userInfo?: { email?: string; phone?: string }
  metadata?: Record<string, unknown>
}

const ALLOWED = new Set(["description", "restrictedPaymentMethods", "receiptEmail", "userInfo", "metadata"])
const ALLOWED_USER_INFO = new Set(["email", "phone"])
const HOOK = "buildCloudPaymentsPaymentParamsWorkflow.hooks.setPaymentParams"

function invalid(message: string): never {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, `${HOOK} ${message}`)
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value)

/**
 * `resultValidator` of `setPaymentParams`. Medusa calls it only when a handler is registered, with
 * what the handler put in its `StepResponse`. Any key outside the list is refused rather than
 * dropped, so a handler that tries to change the amount fails loudly.
 */
export const paymentParamsResultGuard = {
  parse(value: unknown): SetPaymentParamsResult {
    if (!isPlainObject(value)) {
      invalid("handler must return new StepResponse({ ... }) with the parameters to change")
    }
    for (const key of Object.keys(value)) {
      if (!ALLOWED.has(key)) {
        invalid(`may not change "${key}"; it may change ${[...ALLOWED].join(", ")}`)
      }
    }
    if (value.description !== undefined && (typeof value.description !== "string" || !value.description.trim())) {
      invalid("returned a description that is not a non-empty string")
    }
    if (value.receiptEmail !== undefined && typeof value.receiptEmail !== "string") {
      invalid("returned a receiptEmail that is not a string")
    }
    if (value.restrictedPaymentMethods !== undefined) {
      const methods = value.restrictedPaymentMethods
      if (
        !Array.isArray(methods) ||
        methods.some((method) => !(CLOUDPAYMENTS_PAYMENT_METHODS as readonly string[]).includes(method as string))
      ) {
        invalid(`returned restrictedPaymentMethods outside ${CLOUDPAYMENTS_PAYMENT_METHODS.join(", ")}`)
      }
    }
    if (value.userInfo !== undefined) {
      if (!isPlainObject(value.userInfo)) {
        invalid("returned a userInfo that is not an object")
      }
      for (const [key, field] of Object.entries(value.userInfo)) {
        if (!ALLOWED_USER_INFO.has(key)) {
          invalid(`may not change userInfo.${key}`)
        }
        if (field !== undefined && typeof field !== "string") {
          invalid(`returned a userInfo.${key} that is not a string`)
        }
      }
    }
    if (value.metadata !== undefined && !isPlainObject(value.metadata)) {
      invalid("returned metadata that is not an object")
    }
    return value as SetPaymentParamsResult
  },
}

/** The widget parameters with a handler's changes applied. `metadata.cart_id` always stays. */
export function applyPaymentParams(params: WidgetParams, result: SetPaymentParamsResult | undefined): WidgetParams {
  if (!result) {
    return params
  }
  const next: WidgetParams = { ...params }
  if (result.description !== undefined) {
    next.description = result.description.trim()
  }
  if (result.restrictedPaymentMethods !== undefined) {
    next.restrictedPaymentMethods = result.restrictedPaymentMethods
  }
  if (result.receiptEmail !== undefined) {
    next.receiptEmail = result.receiptEmail
  }
  if (result.userInfo !== undefined) {
    next.userInfo = { ...params.userInfo, ...result.userInfo }
  }
  if (result.metadata !== undefined) {
    next.metadata = { ...params.metadata, ...result.metadata, cart_id: params.metadata?.cart_id }
  }
  return next
}

/**
 * Runs when a payment session is created or its amount changes, after the provider built the widget
 * parameters and before they go to the storefront.
 *
 * @property hooks.setPaymentParams - Gets the `cart` and the `params` of `widget.start`. Return
 * `new StepResponse({ description, restrictedPaymentMethods, receiptEmail, userInfo, metadata })`
 * with the keys to change; any other key fails the payment.
 */
export const buildCloudPaymentsPaymentParamsWorkflow = createWorkflow(
  buildCloudPaymentsPaymentParamsWorkflowId,
  (input: BuildCloudPaymentsPaymentParamsInput) => {
    const setPaymentParams = createHook<"setPaymentParams", BuildCloudPaymentsPaymentParamsInput, SetPaymentParamsResult>(
      "setPaymentParams",
      input,
      { resultValidator: paymentParamsResultGuard }
    )
    const params = transform({ input, result: setPaymentParams.getResult() }, ({ input, result }) =>
      applyPaymentParams(input.params, result)
    )
    return new WorkflowResponse(params, { hooks: [setPaymentParams] })
  }
)
