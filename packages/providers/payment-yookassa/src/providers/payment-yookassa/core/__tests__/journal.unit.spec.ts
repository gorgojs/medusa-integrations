import { http, HttpResponse } from "msw"
import YookassaService from "../../services/yookassa"
import { yookassaEvents, yookassaTranslations } from "../../journal-events"
import { YOOKASSA_BASE_URL, makeLogger, server } from "./test-utils"

const options = { shopId: "test_shop_id", secretKey: "test_secret_key", capture: false } as any

/** The provider as Medusa builds it: a cradle with the logger and, here, the journal in it. */
function makeJournaledProvider(instanceId?: string) {
  const emit = jest.fn((_event: any) => "id")
  const registerCatalog = jest.fn()
  const cradle = { logger: makeLogger(), gorgoEventLog: { emit, registerCatalog } }
  const provider = new (YookassaService as any)(cradle, instanceId ? { id: instanceId } : {})
  provider.resolveOptions = async () => options
  const events = () => emit.mock.calls.map(([e]) => e)
  return { provider, events, registerCatalog }
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

describe("YooKassa in the integration's journal", () => {
  it("hands the journal its catalog's translations and its package", () => {
    const { registerCatalog } = makeJournaledProvider("main")
    expect(registerCatalog).toHaveBeenCalledWith("integration:yookassa", yookassaEvents, {
      translations: yookassaTranslations,
      package: { name: "@gorgo/medusa-payment-yookassa", version: expect.any(String) },
    })
  })

  it("writes a created payment under the integration's source and instance", async () => {
    server.use(
      http.post(`${YOOKASSA_BASE_URL}/payments`, () =>
        HttpResponse.json({ id: "pay_1", status: "pending", amount: { value: "1500.00", currency: "RUB" }, metadata: {} })
      )
    )
    const { provider, events } = makeJournaledProvider("shop2")

    await provider.initiatePayment({ amount: 1500, currency_code: "rub", data: { session_id: "payses_1" }, context: {} })

    expect(events()).toEqual([
      expect.objectContaining({
        name: "payment.created",
        source: "integration:yookassa",
        instanceId: "shop2",
        level: "info",
        attributes: expect.objectContaining({
          vendor_payment_id: "pay_1",
          payment_session_id: "payses_1",
          amount: 1500,
          currency: "RUB",
          status: "pending",
          receipt: false,
        }),
      }),
    ])
  })

  it("writes a failed request as an error with the operation, the payment and the HTTP status", async () => {
    server.use(
      http.post(`${YOOKASSA_BASE_URL}/payments/pay_1/cancel`, () =>
        HttpResponse.json({ code: "invalid_request", description: "Payment already captured" }, { status: 400 })
      )
    )
    const { provider, events } = makeJournaledProvider()

    await expect(provider.cancelPayment({ data: { id: "pay_1" }, context: {} })).rejects.toThrow("Payment already captured")

    expect(events()).toEqual([
      expect.objectContaining({
        name: "request.failed",
        level: "error",
        instanceId: null,
        attributes: expect.objectContaining({ operation: "cancelPayment", vendor_payment_id: "pay_1", http_status: "400" }),
      }),
    ])
  })

  it("keeps request and response bodies out of the journal", async () => {
    server.use(
      http.post(`${YOOKASSA_BASE_URL}/payments/pay_1/cancel`, () =>
        HttpResponse.json({ id: "pay_1", status: "canceled", amount: { value: "10.00", currency: "RUB" } })
      )
    )
    const { provider, events } = makeJournaledProvider()

    await provider.cancelPayment({ data: { id: "pay_1" }, context: {} })

    expect(events().map((e) => e.name)).toEqual(["payment.canceled"])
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

/** Whether i18next finds a text for the key: the key itself, or its plural forms (`message_one`, …). */
function hasText(tree: any, key: string): boolean {
  const parts = key.split(".")
  const leaf = parts.pop()!
  const parent = parts.reduce((node, part) => node?.[part], tree)
  if (!parent || typeof parent !== "object") return false
  return typeof parent[leaf] === "string" || Object.keys(parent).some((k) => k.startsWith(`${leaf}_`) && typeof parent[k] === "string")
}

describe("the event log's texts", () => {
  it.each(["en", "ru"] as const)("has a %s text for every key of the catalog", (lang) => {
    const missing = catalogKeys(yookassaEvents).filter((key) => !hasText(yookassaTranslations[lang], key))
    expect(missing).toEqual([])
  })
})
