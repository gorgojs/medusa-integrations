import crypto from "crypto"
import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { createOrderPaymentCollectionWorkflow } from "@medusajs/core-flows"
import { setIntegrationEnabledWorkflow, upsertIntegrationWorkflow } from "@gorgo/medusa-integration/workflows"
import { http, HttpResponse } from "msw"
import { setupServer } from "msw/node"
import { placeOrder, settle } from "./medusa"

/**
 * T-Kassa and YooKassa, called the way Medusa calls them during checkout, against banks mocked in
 * this process (`mockBanks`). What they write is what a real checkout writes.
 *
 * Each payment belongs to a real order: Medusa's payment module opens its session, so the provider
 * gets the session's id, and the order's page in Admin shows what the provider wrote about it.
 */

type Provider = Record<string, (input: any) => Promise<any>>

/** The provider exactly as Medusa built it from medusa-config.ts. */
function paymentProvider(container: MedusaContainer, id: string): Provider {
  const payment = container.resolve(Modules.PAYMENT) as any
  return payment.paymentProviderService_.retrieveProvider(id)
}

/**
 * A real order paid with `providerId`: the order is placed, gets a payment collection, and the
 * payment module opens a session in it, calling the provider's `initiatePayment` as checkout does.
 * Returns the session, its `data` being what the provider answered.
 */
async function orderPayment(container: MedusaContainer, providerId: string, amount: number) {
  const order = await placeOrder(container, { unitPrice: amount })
  const { result: collections } = await createOrderPaymentCollectionWorkflow(container).run({
    input: { order_id: order.id, amount },
  })
  const payment = container.resolve(Modules.PAYMENT)
  return payment.createPaymentSession(collections[0].id, {
    provider_id: providerId,
    currency_code: collections[0].currency_code,
    amount,
    data: {},
  })
}

/**
 * The shop's credentials in an integration's instance, as a merchant enters them in Admin, and the
 * instance switched on. The payment provider reads them from there.
 */
async function connectShop(container: MedusaContainer, providerId: string, title: string, values: Record<string, unknown>) {
  await upsertIntegrationWorkflow(container).run({ input: { provider_id: providerId, title, values }, throwOnError: true })
  await setIntegrationEnabledWorkflow(container).run({ input: { provider_id: providerId, is_enabled: true }, throwOnError: true })
}

/** Swallows the error a provider throws for a failed request: the point is what it wrote. */
export const expectFailure = (work: Promise<unknown>) => work.then(() => undefined, () => undefined)

const TKASSA_PASSWORD = "demo-terminal-password"

export async function tkassa(container: MedusaContainer) {
  await connectShop(container, "int_tkassa_main", "T-Kassa", { terminalKey: "DemoTerminal", password: TKASSA_PASSWORD })
  const provider = paymentProvider(container, "pp_tkassa_tkassa")

  // Paid, then partly refunded.
  const session = await orderPayment(container, "pp_tkassa_tkassa", 2490)
  const captured = await provider.capturePayment({ data: session.data })
  await provider.refundPayment({ amount: 490, data: { ...captured.data, amount: 249000 } })

  // Canceled before it was paid.
  const second = await orderPayment(container, "pp_tkassa_tkassa", 990)
  await provider.cancelPayment({ data: second.data })

  // T-Kassa says "no" with HTTP 200: the provider goes on, the log gets the refusal.
  await provider.cancelPayment({ data: { PaymentId: "refused" } })

  const notification = {
    TerminalKey: "DemoTerminal",
    OrderId: session.id,
    Success: true,
    Status: "CONFIRMED",
    PaymentId: session.data?.PaymentId,
    ErrorCode: "0",
    Amount: 249000,
    CardId: 1,
    Pan: "430000******0777",
    ExpDate: "1230",
  }
  await provider.getWebhookActionAndData({ data: { ...notification, Token: tkassaToken(notification) }, rawData: "", headers: {} })
  await provider.getWebhookActionAndData({ data: { ...notification, Token: "forged" }, rawData: "", headers: {} })
  await settle()
}

/** The notification's signature, as T-Kassa computes it and the provider checks it. */
function tkassaToken(data: Record<string, unknown>): string {
  const keys = ["TerminalKey", "OrderId", "Success", "Status", "PaymentId", "ErrorCode", "Amount", "CardId", "Pan", "ExpDate"]
  const params: Record<string, string> = Object.fromEntries(keys.map((k) => [k, String(data[k])]))
  params.Password = TKASSA_PASSWORD
  const concat = Object.keys(params).sort().map((k) => params[k]).join("")
  return crypto.createHash("sha256").update(concat).digest("hex")
}

export async function yookassa(container: MedusaContainer) {
  await connectShop(container, "int_yookassa_main", "YooKassa main shop", { shopId: "demo-shop", secretKey: "demo-secret" })
  await connectShop(container, "int_yookassa_second", "YooKassa second shop", { shopId: "demo-shop", secretKey: "demo-secret" })

  const main = paymentProvider(container, "pp_yookassa_yookassa")

  // Paid, partly refunded, and confirmed by a notification.
  const session = await orderPayment(container, "pp_yookassa_yookassa", 3200)
  const captured = await main.capturePayment({ data: { ...session.data, status: "waiting_for_capture" } })
  await main.refundPayment({ amount: 1200, data: captured.data, context: {} })

  const payment = { id: session.data?.id, status: "succeeded", amount: { value: "3200.00", currency: "RUB" }, metadata: { session_id: session.id } }
  await main.getWebhookActionAndData({ data: { event: "payment.succeeded", object: payment }, rawData: "", headers: {} })
  // YooKassa still has the payment as pending: the notification does not match and is ignored.
  bankState.set("pay_pending", "pending")
  await main.getWebhookActionAndData({ data: { event: "payment.succeeded", object: { ...payment, id: "pay_pending" } }, rawData: "", headers: {} })

  await expectFailure(main.cancelPayment({ data: { id: "pay_captured" }, context: {} }))

  // The second shop takes another order.
  const second = paymentProvider(container, "pp_yookassa_yookassa-second")
  const other = await orderPayment(container, "pp_yookassa_yookassa-second", 750)
  await second.capturePayment({ data: { ...other.data, status: "waiting_for_capture" } })
  await settle()
}

// ── Banks ───────────────────────────────────────────────────────────────────

/** Status of each mocked payment, so a check after a webhook sees what the bank would. */
const bankState = new Map<string, string>()
/** What each mocked payment was created with, which a bank repeats in every answer about it. */
const tkassaOrders = new Map<string, string>()
const yookassaMetadata = new Map<string, unknown>()
let counter = 0

export function mockBanks() {
  const T = "https://securepay.tinkoff.ru/v2"
  const Y = "https://api.yookassa.ru/v3"
  const id = (prefix: string) => `${prefix}${Date.now()}${counter++}`

  return setupServer(
    http.post(`${T}/Init`, async ({ request }) => {
      const body = (await request.json()) as Record<string, any>
      const PaymentId = id("")
      tkassaOrders.set(PaymentId, body.OrderId)
      return HttpResponse.json({ Success: true, ErrorCode: "0", TerminalKey: body.TerminalKey, Status: "NEW", PaymentId, OrderId: body.OrderId, Amount: body.Amount, PaymentURL: "https://securepay.tinkoff.ru/demo" })
    }),
    http.post(`${T}/Confirm`, async ({ request }) => {
      const body = (await request.json()) as Record<string, any>
      return HttpResponse.json({ Success: true, ErrorCode: "0", Status: "CONFIRMED", PaymentId: body.PaymentId, OrderId: tkassaOrders.get(String(body.PaymentId)) })
    }),
    http.post(`${T}/Cancel`, async ({ request }) => {
      const body = (await request.json()) as Record<string, any>
      if (body.PaymentId === "refused") {
        return HttpResponse.json({ Success: false, ErrorCode: "1003", Message: "Неверный статус платежа", Details: "Платёж уже возвращён" })
      }
      return HttpResponse.json({ Success: true, ErrorCode: "0", Status: body.Amount ? "PARTIAL_REFUNDED" : "REVERSED", PaymentId: body.PaymentId, OrderId: tkassaOrders.get(String(body.PaymentId)) })
    }),

    http.post(`${Y}/payments`, async ({ request }) => {
      const body = (await request.json()) as Record<string, any>
      const paymentId = id("pay_")
      bankState.set(paymentId, "pending")
      yookassaMetadata.set(paymentId, body.metadata)
      return HttpResponse.json({ id: paymentId, status: "pending", paid: false, amount: body.amount, metadata: body.metadata, confirmation: { type: "redirect", confirmation_url: "https://yoomoney.ru/demo" } })
    }),
    http.post(`${Y}/payments/:id/capture`, async ({ params, request }) => {
      const body = (await request.json()) as Record<string, any>
      bankState.set(String(params.id), "succeeded")
      return HttpResponse.json({ id: params.id, status: "succeeded", paid: true, amount: body.amount, metadata: yookassaMetadata.get(String(params.id)) })
    }),
    http.post(`${Y}/payments/:id/cancel`, ({ params }) => {
      if (params.id === "pay_captured") {
        return HttpResponse.json({ type: "error", code: "invalid_request", description: "Payment in status succeeded cannot be canceled" }, { status: 400 })
      }
      bankState.set(String(params.id), "canceled")
      return HttpResponse.json({ id: params.id, status: "canceled", metadata: yookassaMetadata.get(String(params.id)) })
    }),
    http.get(`${Y}/payments/:id`, ({ params }) =>
      HttpResponse.json({ id: params.id, status: bankState.get(String(params.id)) ?? "succeeded", amount: { value: "3200.00", currency: "RUB" }, metadata: yookassaMetadata.get(String(params.id)) ?? {} })
    ),
    http.post(`${Y}/refunds`, async ({ request }) => {
      const body = (await request.json()) as Record<string, any>
      return HttpResponse.json({ id: id("rfnd_"), status: "succeeded", payment_id: body.payment_id, amount: body.amount })
    })
  )
}
