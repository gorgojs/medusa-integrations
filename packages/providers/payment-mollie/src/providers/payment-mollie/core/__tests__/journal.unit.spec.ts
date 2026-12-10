import { PaymentActions } from "@medusajs/framework/utils"
import MollieService from "../../services/mollie"
import { mollieEvents, mollieTranslations } from "../../journal-events"
import {
  API_KEY,
  CART,
  COLLECTION_ID,
  DEFAULT_OPTIONS,
  makeClient,
  makeLogger,
  mollieError,
  payment,
  PAYMENT_ID,
  RETURN_URL,
  SESSION_ID,
  sessionData,
} from "./test-utils"

/** The provider as Medusa builds it: a cradle with the logger and, here, the journal in it. */
function makeJournaledProvider(instanceId = "mollie-1") {
  const emit = jest.fn((_event: any) => "id")
  const registerCatalog = jest.fn()
  const client = makeClient()
  const cradle = { logger: makeLogger(), gorgoEventLog: { emit, registerCatalog } }
  const provider = new (MollieService as any)(cradle, { id: instanceId })
  provider.resolveOptions = async () => DEFAULT_OPTIONS
  provider.getClient = () => client
  provider.getPaymentCollectionId = jest.fn().mockResolvedValue(COLLECTION_ID)
  provider.getMollieCart = jest.fn().mockResolvedValue(CART)
  provider.paymentSessionExists = jest.fn().mockResolvedValue(true)
  const events = () => emit.mock.calls.map(([e]) => e)
  return { provider, client, events, registerCatalog }
}

describe("Mollie in the integration's journal", () => {
  it("hands the journal its catalog and writes a created payment under the integration's source and instance", async () => {
    const { provider, client, events, registerCatalog } = makeJournaledProvider("main")
    client.payments.create.mockResolvedValue(payment())

    await provider.initiatePayment({
      amount: 19.99,
      currency_code: "eur",
      data: { session_id: SESSION_ID, redirect_url: RETURN_URL },
      context: {},
    })

    expect(registerCatalog).toHaveBeenCalledWith("integration:mollie", mollieEvents, {
      translations: mollieTranslations,
      package: { name: "@gorgo/medusa-payment-mollie", version: expect.any(String) },
    })
    expect(events()).toEqual([
      expect.objectContaining({
        name: "payment.created",
        source: "integration:mollie",
        instanceId: "main",
        attributes: expect.objectContaining({
          vendor_payment_id: PAYMENT_ID,
          payment_session_id: SESSION_ID,
          amount: 19.99,
          currency: "EUR",
          status: "open",
          mode: "test",
        }),
      }),
    ])
    const written = JSON.stringify(events())
    expect(written).not.toContain(API_KEY)
    expect(written).not.toContain(CART.email as string)
  })

  it("writes a Mollie error as a failed request with its HTTP status", async () => {
    const { provider, client, events } = makeJournaledProvider()
    client.payments.get.mockRejectedValue(mollieError(422, "The payment cannot be captured"))

    await expect(provider.capturePayment({ data: sessionData({ status: "authorized" }) })).rejects.toThrow()

    expect(events()).toEqual([
      expect.objectContaining({
        name: "request.failed",
        level: "error",
        attributes: expect.objectContaining({
          operation: "capturePayment",
          vendor_payment_id: PAYMENT_ID,
          payment_session_id: SESSION_ID,
          http_status: "422",
          error_code: "mollie_422",
        }),
      }),
    ])
  })

  it("writes a failed payment once, as payment.failed", async () => {
    const { provider, client, events } = makeJournaledProvider()
    client.payments.get.mockResolvedValue(
      payment({ status: "failed", details: { failureReason: "insufficient_funds", failureMessage: "Not enough funds" } })
    )

    await expect(provider.authorizePayment({ data: sessionData() })).rejects.toThrow("Not enough funds")

    expect(events().map((e) => [e.name, e.level])).toEqual([["payment.failed", "warn"]])
  })

  it("writes a status it does not know as a warning", async () => {
    const { provider, client, events } = makeJournaledProvider()
    client.payments.get.mockResolvedValue(payment({ status: "reversed" }))

    await provider.getPaymentStatus({ data: sessionData() })

    expect(events()).toContainEqual(
      expect.objectContaining({ name: "payment.status_unknown", level: "warn", attributes: expect.objectContaining({ status: "reversed" }) })
    )
  })

  it("writes a webhook for a payment the account does not have as rejected", async () => {
    const { provider, client, events } = makeJournaledProvider()
    client.payments.get.mockRejectedValue(mollieError(404, "No payment exists with token tr_forged"))

    const result = await provider.getWebhookActionAndData({ data: { id: "tr_forged" }, rawData: "id=tr_forged", headers: {} })

    expect(result.action).toBe(PaymentActions.NOT_SUPPORTED)
    expect(events()).toEqual([
      expect.objectContaining({
        name: "webhook.rejected",
        level: "warn",
        attributes: expect.objectContaining({ vendor_payment_id: "tr_forged", reason: "unknown_payment" }),
      }),
    ])
  })

  it("writes a handled webhook with the action Medusa takes", async () => {
    const { provider, client, events } = makeJournaledProvider()
    client.payments.get.mockResolvedValue(payment({ status: "paid" }))

    await provider.getWebhookActionAndData({ data: { id: PAYMENT_ID }, rawData: `id=${PAYMENT_ID}`, headers: {} })

    expect(events()).toEqual([
      expect.objectContaining({
        name: "webhook.received",
        attributes: expect.objectContaining({
          vendor_payment_id: PAYMENT_ID,
          payment_session_id: SESSION_ID,
          status: "paid",
          action: PaymentActions.SUCCESSFUL,
        }),
      }),
    ])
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
  const value = key.split(".").reduce((node, part) => node?.[part], tree)
  return typeof value === "string"
}

describe("the event log's texts", () => {
  it.each(["en", "ru"] as const)("has a %s text for every key of the catalog", (lang) => {
    const missing = catalogKeys(mollieEvents).filter((key) => !hasText(mollieTranslations[lang], key))
    expect(missing).toEqual([])
  })
})
