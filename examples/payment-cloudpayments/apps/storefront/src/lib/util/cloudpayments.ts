export const CLOUDPAYMENTS_SCRIPT_URL =
  "https://widget.cloudpayments.ru/bundles/cloudpayments.js"

/** What `start` resolves with once the customer is done with the widget. */
export type CloudPaymentsWidgetResult = {
  type?: "cancel" | "payment" | "installment" | "error"
  status?: "success" | "fail" | "appointment" | "reject" | "cancel"
  data?: Record<string, unknown>
}

declare global {
  interface Window {
    cp?: {
      CloudPayments: new () => {
        /** `params` is `data.widget` of the payment session, built by the backend. */
        start: (
          params: Record<string, unknown>
        ) => Promise<CloudPaymentsWidgetResult>
      }
    }
  }
}

/** The languages the widget speaks that this storefront can ask for. */
export const cloudPaymentsCulture = (locale: string) =>
  locale === "ru" ? "ru-RU" : "en-US"
