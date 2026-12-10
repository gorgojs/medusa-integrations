import { createHmac } from "node:crypto"
import { PaymentActions } from "@medusajs/framework/utils"
import AuthorizeNetService from "../../services/authorizenet"
import { authorizenetEvents, authorizenetTranslations } from "../../journal-events"
import {
  approved,
  CART,
  COLLECTION_ID,
  DEFAULT_OPTIONS,
  details,
  gatewayError,
  makeClient,
  makeLogger,
  SESSION_ID,
  sessionData,
  TOKEN,
  TRANS_ID,
} from "./test-utils"

/** The provider as Medusa builds it: a cradle with the logger and, here, the journal in it. */
function makeJournaledProvider(instanceId = "authorizenet-1") {
  const emit = jest.fn((_event: any) => "id")
  const registerCatalog = jest.fn()
  const client = makeClient()
  const cradle = { logger: makeLogger(), gorgoEventLog: { emit, registerCatalog } }
  const provider = new (AuthorizeNetService as any)(cradle, { id: instanceId })
  provider.resolveOptions = async () => DEFAULT_OPTIONS
  provider.getClient = () => client
  provider.getPaymentCollectionId = jest.fn().mockResolvedValue(COLLECTION_ID)
  provider.getAuthorizeNetCart = jest.fn().mockResolvedValue(CART)
  const events = () => emit.mock.calls.map(([e]) => e)
  return { provider, client, events, registerCatalog }
}

function webhook(eventType: string, key = DEFAULT_OPTIONS.signatureKey as string) {
  const body = JSON.stringify({
    notificationId: "n-1",
    eventType,
    payload: { merchantReferenceId: SESSION_ID, authAmount: 19.99, entityName: "transaction", id: TRANS_ID },
  })
  const signature = `sha512=${createHmac("sha512", key).update(body).digest("hex").toUpperCase()}`
  return { data: JSON.parse(body), rawData: Buffer.from(body), headers: { "x-anet-signature": signature } }
}

describe("Authorize.net in the integration's journal", () => {
  it("hands the journal its catalog and writes a started payment under the integration's source and instance", async () => {
    const { provider, events, registerCatalog } = makeJournaledProvider("main")

    await provider.initiatePayment({
      amount: 19.99,
      currency_code: "usd",
      data: { session_id: SESSION_ID, opaque_data: { dataDescriptor: "COMMON.ACCEPT.INAPP.PAYMENT", dataValue: TOKEN } },
      context: {},
    })

    expect(registerCatalog).toHaveBeenCalledWith("integration:authorizenet", authorizenetEvents, {
      translations: authorizenetTranslations,
      package: { name: "@gorgo/medusa-payment-authorizenet", version: expect.any(String) },
    })
    expect(events()).toEqual([
      expect.objectContaining({
        name: "payment.initiated",
        source: "integration:authorizenet",
        instanceId: "main",
        attributes: expect.objectContaining({ payment_session_id: SESSION_ID, amount: 19.99, currency: "USD" }),
      }),
    ])
    expect(JSON.stringify(events())).not.toContain(TOKEN)
  })

  it("writes an authorization without the token, the keys or the buyer's details", async () => {
    const { provider, client, events } = makeJournaledProvider()
    client.createTransaction.mockResolvedValue(approved())

    await provider.authorizePayment({ data: sessionData() })

    expect(events()).toEqual([
      expect.objectContaining({
        name: "payment.authorized",
        attributes: expect.objectContaining({
          vendor_payment_id: TRANS_ID,
          payment_session_id: SESSION_ID,
          amount: 19.99,
          currency: "USD",
          transaction_type: "authCaptureTransaction",
        }),
      }),
    ])
    const written = JSON.stringify(events())
    for (const secret of [TOKEN, DEFAULT_OPTIONS.transactionKey, DEFAULT_OPTIONS.apiLoginId, CART.email as string, "1 Main St"]) {
      expect(written).not.toContain(secret)
    }
  })

  it("writes a declined transaction as a failed request with the gateway's codes", async () => {
    const { provider, client, events } = makeJournaledProvider()
    client.createTransaction.mockRejectedValue(gatewayError("2", "This transaction has been declined.", "2"))

    await expect(provider.authorizePayment({ data: sessionData() })).rejects.toThrow()

    expect(events()).toEqual([
      expect.objectContaining({
        name: "request.failed",
        level: "error",
        attributes: expect.objectContaining({
          operation: "authorizePayment",
          payment_session_id: SESSION_ID,
          error_code: "2",
          response_code: "2",
        }),
      }),
    ])
  })

  it("writes a status it does not know as a warning", async () => {
    const { provider, client, events } = makeJournaledProvider()
    client.getTransactionDetails.mockResolvedValue(details("somethingNew"))

    await provider.getPaymentStatus({ data: { session_id: SESSION_ID, transId: TRANS_ID } })

    expect(events()).toContainEqual(
      expect.objectContaining({ name: "payment.status_unknown", level: "warn", attributes: expect.objectContaining({ status: "somethingNew" }) })
    )
  })

  it("writes a webhook with a wrong signature as rejected", async () => {
    const { provider, events } = makeJournaledProvider()

    const result = await provider.getWebhookActionAndData(webhook("net.authorize.payment.fraud.approved", "other-key"))

    expect(result.action).toBe(PaymentActions.NOT_SUPPORTED)
    expect(events()).toEqual([
      expect.objectContaining({ name: "webhook.rejected", level: "warn", attributes: { reason: "bad_signature" } }),
    ])
  })

  it("writes a handled webhook with the action Medusa takes, and a refund made outside Medusa as ignored", async () => {
    const { provider, events } = makeJournaledProvider()

    await provider.getWebhookActionAndData(webhook("net.authorize.payment.fraud.approved"))
    await provider.getWebhookActionAndData(webhook("net.authorize.payment.refund.created"))

    expect(events()).toEqual([
      expect.objectContaining({
        name: "webhook.received",
        attributes: expect.objectContaining({
          vendor_payment_id: TRANS_ID,
          payment_session_id: SESSION_ID,
          event_type: "net.authorize.payment.fraud.approved",
          action: PaymentActions.AUTHORIZED,
        }),
      }),
      expect.objectContaining({ name: "webhook.ignored", attributes: expect.objectContaining({ reason: "not_recorded" }) }),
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
    const missing = catalogKeys(authorizenetEvents).filter((key) => !hasText(authorizenetTranslations[lang], key))
    expect(missing).toEqual([])
  })
})
