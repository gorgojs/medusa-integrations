import Stripe from "stripe"
import { PaymentActions } from "@medusajs/framework/utils"
import { stripeEvents, stripeTranslations } from "../../journal-events"
import { intent, INTENT_ID, invalidRequest, makeProvider, SESSION_ID, signedWebhook } from "./test-utils"

const session = { session_id: SESSION_ID, id: INTENT_ID, amount: 1999, currency: "usd", status: "requires_payment_method" }

describe("Stripe in the integration's journal", () => {
  it("hands the journal its catalog and writes a created PaymentIntent under the integration's source and instance", async () => {
    const { provider, stripe, journal, events } = makeProvider()
    stripe.paymentIntents.create.mockResolvedValue(intent())

    await provider.initiatePayment({ amount: 19.99, currency_code: "usd", data: { session_id: SESSION_ID }, context: {} })

    expect(journal.registerCatalog).toHaveBeenCalledWith("integration:stripe", stripeEvents, {
      translations: stripeTranslations,
      package: { name: "@gorgo/medusa-payment-stripe", version: expect.any(String) },
    })
    expect(events()).toEqual([
      expect.objectContaining({
        name: "payment.created",
        source: "integration:stripe",
        instanceId: "stripe-1",
        attributes: expect.objectContaining({
          vendor_payment_id: INTENT_ID,
          payment_session_id: SESSION_ID,
          amount: 19.99,
          currency: "USD",
          status: "requires_payment_method",
          capture_method: "automatic_async",
        }),
      }),
    ])
  })

  it("writes an authorized payment, and a PaymentIntent the buyer has not paid as a warning", async () => {
    const { provider, stripe, events } = makeProvider()
    stripe.paymentIntents.retrieve
      .mockResolvedValueOnce(intent({ status: "requires_capture" }))
      .mockResolvedValueOnce(intent({ status: "requires_payment_method" }))

    await provider.authorizePayment({ data: session })
    await provider.authorizePayment({ data: session })

    expect(events()).toEqual([
      expect.objectContaining({
        name: "payment.authorized",
        level: "info",
        attributes: expect.objectContaining({ vendor_payment_id: INTENT_ID, amount: 19.99, currency: "USD", status: "requires_capture" }),
      }),
      expect.objectContaining({
        name: "payment.not_authorized",
        level: "warn",
        attributes: expect.objectContaining({ status: "requires_payment_method", medusa_status: "pending" }),
      }),
    ])
  })

  it("writes a capture, a refund and a cancel with their amounts", async () => {
    const { provider, stripe, events } = makeProvider()
    stripe.paymentIntents.capture.mockResolvedValue(intent({ status: "succeeded", amount_received: 1999 }))
    stripe.refunds.create.mockResolvedValue({ id: "re_1", status: "succeeded", amount: 500, currency: "usd" })
    stripe.paymentIntents.cancel.mockResolvedValue(intent({ status: "canceled" }))

    await provider.capturePayment({ data: { ...session, status: "requires_capture" } })
    await provider.refundPayment({ amount: 5, data: { ...session, status: "succeeded" } })
    await provider.cancelPayment({ data: { ...session, status: "requires_capture" } })

    expect(events().map((e) => [e.name, e.attributes])).toEqual([
      ["payment.captured", expect.objectContaining({ vendor_payment_id: INTENT_ID, amount: 19.99, currency: "USD" })],
      ["payment.refunded", expect.objectContaining({ refund_id: "re_1", amount: 5, currency: "USD", status: "succeeded" })],
      ["payment.canceled", expect.objectContaining({ vendor_payment_id: INTENT_ID, operation: "cancelPayment" })],
    ])
  })

  it("writes a failed request with Stripe's error type, code, decline code and request id", async () => {
    const { provider, stripe, events } = makeProvider()
    stripe.paymentIntents.retrieve.mockRejectedValue(
      new Stripe.errors.StripeCardError({ message: "Your card was declined.", code: "card_declined", decline_code: "insufficient_funds", requestId: "req_9", statusCode: 402 } as any)
    )

    await expect(provider.authorizePayment({ data: session })).rejects.toThrow()

    expect(events()).toEqual([
      expect.objectContaining({
        name: "request.failed",
        level: "error",
        attributes: expect.objectContaining({
          operation: "authorizePayment",
          vendor_payment_id: INTENT_ID,
          payment_session_id: SESSION_ID,
          error_type: "StripeCardError",
          error_code: "card_declined",
          decline_code: "insufficient_funds",
          request_id: "req_9",
        }),
      }),
    ])
  })

  it("writes a session it could not cancel on delete as a warning, not an error", async () => {
    const { provider, stripe, events } = makeProvider()
    stripe.paymentIntents.cancel.mockRejectedValue(invalidRequest("resource_missing"))

    await provider.deletePayment({ data: session })

    expect(events()).toEqual([
      expect.objectContaining({ name: "request.failed", level: "warn", attributes: expect.objectContaining({ operation: "deletePayment", error_code: "resource_missing" }) }),
    ])
  })

  it("writes a status Stripe added that the provider does not know", async () => {
    const { provider, stripe, events } = makeProvider()
    stripe.paymentIntents.retrieve.mockResolvedValue(intent({ status: "requires_reauthorization" }))

    await provider.getPaymentStatus({ data: session })

    expect(events().map((e) => [e.name, e.level])).toEqual([
      ["payment.status_unexpected", "warn"],
      ["payment.status_checked", "debug"],
    ])
  })

  it("writes a received webhook, a rejected signature and an unhandled event type", async () => {
    const { provider, events } = makeProvider()
    const paid = {
      type: "payment_intent.succeeded",
      data: { object: { id: INTENT_ID, object: "payment_intent", amount_received: 1999, currency: "usd", metadata: { session_id: SESSION_ID } } },
    }

    await provider.getWebhookActionAndData(signedWebhook(paid))
    await provider.getWebhookActionAndData(signedWebhook(paid, { secret: "whsec_other" }))
    await provider.getWebhookActionAndData(signedWebhook({ type: "customer.created", data: { object: {} } }))

    expect(events().map((e) => [e.name, e.level, e.attributes])).toEqual([
      [
        "webhook.received",
        "info",
        expect.objectContaining({ event_type: "payment_intent.succeeded", vendor_payment_id: INTENT_ID, amount: 19.99, action: PaymentActions.SUCCESSFUL }),
      ],
      ["webhook.rejected", "warn", expect.objectContaining({ reason: "bad_signature" })],
      ["webhook.ignored", "info", expect.objectContaining({ event_type: "customer.created", reason: "unhandled_type" })],
    ])
  })

  it("never writes the secret key, the signing secret, the signature or the client secret", async () => {
    const { provider, stripe, events } = makeProvider()
    stripe.paymentIntents.create.mockResolvedValue(intent())
    const request = signedWebhook({ type: "payment_intent.succeeded", data: { object: { id: INTENT_ID, metadata: {} } } })

    await provider.initiatePayment({ amount: 19.99, currency_code: "usd", data: { session_id: SESSION_ID }, context: {} })
    await provider.getWebhookActionAndData(request)

    const written = JSON.stringify(events())
    for (const secret of ["sk_test_123", "whsec_123", "pi_1_secret_abc", request.headers["stripe-signature"]]) {
      expect(written).not.toContain(secret)
    }
  })
})

/** Every key the catalog points at: names and messages of events, attribute labels and value labels. */
function catalogKeys(catalog: Record<string, any>): string[] {
  const keys: string[] = []
  for (const def of Object.values(catalog)) {
    if (def.label) keys.push(def.label)
    if (def.message) keys.push(def.message)
    for (const attr of Object.values<any>(def.attributes ?? {})) {
      if (attr.label) keys.push(attr.label)
      keys.push(...Object.values<string>(attr.values ?? {}))
    }
  }
  return [...new Set(keys)]
}

function hasText(tree: any, key: string): boolean {
  const parts = key.split(".")
  const leaf = parts.pop()!
  const parent = parts.reduce((node, part) => node?.[part], tree)
  if (!parent || typeof parent !== "object") return false
  return typeof parent[leaf] === "string" || Object.keys(parent).some((k) => k.startsWith(`${leaf}_`) && typeof parent[k] === "string")
}

describe("the event log's texts", () => {
  it.each(["en", "ru"] as const)("has a %s text for every key of the catalog", (lang) => {
    const missing = catalogKeys(stripeEvents).filter((key) => !hasText(stripeTranslations[lang], key))
    expect(missing).toEqual([])
  })
})
