"use client"

import { initiatePaymentSession } from "@lib/data/cart"
import { cloudPaymentsCulture } from "@lib/util/cloudpayments"
import { useCloudPaymentsWidgetReady } from "@modules/checkout/components/payment-wrapper/cloudpayments-wrapper"
import { useLocale } from "next-intl"
import {
  PaymentButtonShell,
  type PaymentProviderButtonProps,
  usePlaceOrder,
} from "../shared"

type CloudPaymentsButtonProps = PaymentProviderButtonProps & {
  providerId: string
}

/**
 * Pays in the CloudPayments widget. The click starts the payment session, whose `data.widget`
 * holds the parameters the backend built for the cart's final amount, and opens the widget with
 * them. A successful payment places the order, a failed one leaves the button ready for another
 * try, and closing the widget leaves the customer on the payment step.
 */
const CloudPaymentsPaymentButton = ({
  cart,
  providerId,
  notReady,
  label,
  cartUpdating,
  "data-testid": dataTestId,
}: CloudPaymentsButtonProps) => {
  const locale = useLocale()
  const widgetReady = useCloudPaymentsWidgetReady()
  const {
    submitting,
    setSubmitting,
    errorMessage,
    setErrorMessage,
    completeOrder,
  } = usePlaceOrder()

  const fail = (message: string) => {
    setErrorMessage(message)
    setSubmitting(false)
  }

  const handlePayment = async () => {
    if (submitting || !window.cp) {
      return
    }
    setErrorMessage(null)
    setSubmitting(true)

    let params: Record<string, unknown> | undefined
    try {
      const { payment_collection } = await initiatePaymentSession(cart, {
        provider_id: providerId,
        data: { culture: cloudPaymentsCulture(locale) },
      })
      params = payment_collection.payment_sessions?.find(
        (session) => session.provider_id === providerId
      )?.data?.widget as Record<string, unknown> | undefined
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err))
    }

    if (!params) {
      return fail("payment failed")
    }

    try {
      const result = await new window.cp.CloudPayments().start(params)

      if (result.status === "success") {
        return await completeOrder()
      }
      if (result.type === "cancel" || result.status === "cancel") {
        return setSubmitting(false)
      }
      console.error("CloudPayments payment failed", result)
      fail("payment failed")
    } catch (err) {
      console.error("CloudPayments widget failed", err)
      fail("payment failed")
    }
  }

  return (
    // `isolate` keeps the button in its own stacking context, under the checkout modals
    <div className="isolate">
      <PaymentButtonShell
        label={label}
        onClick={handlePayment}
        disabled={notReady || !widgetReady}
        loading={submitting || cartUpdating}
        errorMessage={errorMessage}
        errorTestId="cloudpayments-payment-error-message"
        data-testid={dataTestId}
      />
    </div>
  )
}

export default CloudPaymentsPaymentButton
