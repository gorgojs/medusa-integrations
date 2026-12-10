import { PaymentActions } from "@medusajs/framework/utils"
import { paypalEvents, paypalTranslations } from "../../journal-events"
import { makeProvider, order, ORDER_ID, paypalError, SESSION_ID, withPayments } from "./test-utils"

const session = { session_id: SESSION_ID, paypal_order_id: ORDER_ID, currency_code: "EUR" }

const HEADERS = {
  "paypal-auth-algo": "SHA256withRSA",
  "paypal-cert-url": "https://api-m.sandbox.paypal.com/v1/notifications/certs/CERT-1",
  "paypal-transmission-id": "TX-1",
  "paypal-transmission-sig": "SIG",
  "paypal-transmission-time": "2026-10-12T10:00:00Z",
}

function webhook(eventType: string, resource: Record<string, unknown> = {}) {
  const body = JSON.stringify({
    id: "WH-EVENT-1",
    event_type: eventType,
    resource: { id: "RES-1", amount: { currency_code: "EUR", value: "10.00" }, ...resource },
  })
  return { data: JSON.parse(body), rawData: Buffer.from(body), headers: HEADERS }
}

describe("PayPal in the integration's journal", () => {
  it("hands the journal its catalog and writes a created order under the integration's source and instance", async () => {
    const { provider, client, journal, events } = makeProvider()
    client.createOrder.mockResolvedValue(order())

    await provider.initiatePayment({ amount: 10, currency_code: "eur", data: { session_id: SESSION_ID }, context: {} })

    expect(journal.registerCatalog).toHaveBeenCalledWith("integration:paypal", paypalEvents, {
      translations: paypalTranslations,
      package: { name: "@gorgo/medusa-payment-paypal", version: expect.any(String) },
    })
    expect(events()).toEqual([
      expect.objectContaining({
        name: "payment.created",
        source: "integration:paypal",
        instanceId: "paypal-1",
        attributes: expect.objectContaining({
          vendor_payment_id: ORDER_ID,
          payment_session_id: SESSION_ID,
          amount: 10,
          currency: "EUR",
          status: "CREATED",
          intent: "CAPTURE",
          reused: false,
        }),
      }),
    ])
  })

  it("writes a capture when the cart completes, and an unapproved order as a warning", async () => {
    const { provider, client, events } = makeProvider()
    client.getOrder.mockResolvedValueOnce(order({ status: "APPROVED" })).mockResolvedValueOnce(order({ status: "PAYER_ACTION_REQUIRED" }))
    client.captureOrder.mockResolvedValue(withPayments({ captures: [{ id: "CAP-1", status: "COMPLETED" }] }))

    await provider.authorizePayment({ data: session, context: { idempotency_key: SESSION_ID } })
    await provider.authorizePayment({ data: session, context: { idempotency_key: SESSION_ID } })

    expect(events().map((e) => [e.name, e.level, e.attributes])).toEqual([
      ["payment.captured", "info", expect.objectContaining({ vendor_payment_id: ORDER_ID, capture_id: "CAP-1", amount: 10, currency: "EUR", status: "COMPLETED" })],
      ["payment.not_authorized", "warn", expect.objectContaining({ status: "PAYER_ACTION_REQUIRED", medusa_status: "requires_more" })],
    ])
  })

  it("writes an authorization, a refund and a void", async () => {
    const { provider, client, events } = makeProvider()
    client.getOrder.mockResolvedValue(order({ status: "APPROVED", intent: "AUTHORIZE" }))
    client.authorizeOrder.mockResolvedValue(withPayments({ authorizations: [{ id: "AUTH-1", status: "CREATED" }] }))
    client.refundCapture.mockResolvedValue({ id: "REF-1", status: "COMPLETED" })
    client.voidAuthorization.mockResolvedValue({ status: "VOIDED" })

    await provider.authorizePayment({ data: session, context: { idempotency_key: SESSION_ID } })
    await provider.refundPayment({ amount: 4, data: { ...session, capture_id: "CAP-1" }, context: {} })
    await provider.cancelPayment({ data: { ...session, authorization_id: "AUTH-1" }, context: {} })

    expect(events().map((e) => [e.name, e.attributes])).toEqual([
      ["payment.authorized", expect.objectContaining({ authorization_id: "AUTH-1", amount: 10, currency: "EUR" })],
      ["payment.refunded", expect.objectContaining({ capture_id: "CAP-1", refund_id: "REF-1", amount: 4, currency: "EUR" })],
      ["payment.canceled", expect.objectContaining({ authorization_id: "AUTH-1", status: "VOIDED" })],
    ])
  })

  it("writes a failed request with PayPal's issue, HTTP status and debug id", async () => {
    const { provider, client, events } = makeProvider()
    client.getOrder.mockRejectedValue(
      paypalError("getOrder", 404, { name: "RESOURCE_NOT_FOUND", details: [{ issue: "INVALID_RESOURCE_ID" }], debug_id: "dbg-1" })
    )

    await expect(provider.retrievePayment({ data: session })).rejects.toThrow()

    expect(events()).toEqual([
      expect.objectContaining({
        name: "request.failed",
        level: "error",
        attributes: expect.objectContaining({
          operation: "retrievePayment",
          vendor_payment_id: ORDER_ID,
          payment_session_id: SESSION_ID,
          error_code: "INVALID_RESOURCE_ID",
          http_status: 404,
          debug_id: "dbg-1",
        }),
      }),
    ])
  })

  it("writes an order status PayPal added that the provider does not know", async () => {
    const { provider, client, events } = makeProvider()
    client.getOrder.mockResolvedValue(order({ status: "SOMETHING_NEW" }))

    await provider.getPaymentStatus({ data: session })

    expect(events().map((e) => [e.name, e.level])).toEqual([
      ["payment.status_unexpected", "warn"],
      ["payment.status_checked", "debug"],
    ])
  })

  it("writes a received webhook, a failed signature check and an unhandled event type", async () => {
    const { provider, client, events } = makeProvider({ webhookId: "WH-1" })
    client.verifyWebhookSignature
      .mockResolvedValueOnce({ verification_status: "SUCCESS" })
      .mockResolvedValueOnce({ verification_status: "FAILURE" })
      .mockResolvedValueOnce({ verification_status: "SUCCESS" })

    await provider.getWebhookActionAndData(
      webhook("PAYMENT.CAPTURE.COMPLETED", { custom_id: SESSION_ID, supplementary_data: { related_ids: { order_id: ORDER_ID } } })
    )
    await provider.getWebhookActionAndData(webhook("PAYMENT.CAPTURE.COMPLETED", { custom_id: SESSION_ID }))
    await provider.getWebhookActionAndData(webhook("CHECKOUT.ORDER.APPROVED"))

    expect(events().map((e) => [e.name, e.level, e.attributes])).toEqual([
      [
        "webhook.received",
        "info",
        expect.objectContaining({
          event_type: "PAYMENT.CAPTURE.COMPLETED",
          vendor_payment_id: ORDER_ID,
          payment_session_id: SESSION_ID,
          amount: 10,
          action: PaymentActions.SUCCESSFUL,
        }),
      ],
      ["webhook.rejected", "warn", expect.objectContaining({ reason: "bad_signature", verification_status: "FAILURE" })],
      ["webhook.ignored", "info", expect.objectContaining({ event_type: "CHECKOUT.ORDER.APPROVED", reason: "unhandled_type" })],
    ])
  })

  it("never writes the client id, the client secret or the buyer's details", async () => {
    const { provider, client, events } = makeProvider()
    client.createOrder.mockResolvedValue(order())

    await provider.initiatePayment({
      amount: 10,
      currency_code: "eur",
      data: { session_id: SESSION_ID, email: "buyer@example.com", shipping_address: { first_name: "Jane", address_1: "1 Main St", country_code: "de" } },
      context: {},
    })

    const written = JSON.stringify(events())
    for (const secret of ["client-id", "client-secret", "buyer@example.com", "1 Main St"]) {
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
    const missing = catalogKeys(paypalEvents).filter((key) => !hasText(paypalTranslations[lang], key))
    expect(missing).toEqual([])
  })
})
