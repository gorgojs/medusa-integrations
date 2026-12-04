import { http, HttpResponse } from "msw"
import TkassaService from "../../services/tkassa"
import { tkassaEvents, tkassaTranslations } from "../../journal-events"
import { TKASSA_BASE_URL, makeLogger, server } from "./test-utils"

const options = { terminalKey: "TestTerminalKey", password: "test_password", capture: false } as any

/** The provider as Medusa builds it: a cradle with the logger and, here, the journal in it. */
function makeJournaledProvider(opts = options, instanceId?: string) {
  const emit = jest.fn((_event: any) => "id")
  const registerCatalog = jest.fn()
  const cradle = { logger: makeLogger(), gorgoEventLog: { emit, registerCatalog } }
  const provider = new (TkassaService as any)(cradle, instanceId ? { id: instanceId } : {})
  provider.resolveOptions = async () => opts
  const events = () => emit.mock.calls.map(([e]) => e)
  return { provider, events, registerCatalog }
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

describe("T-Kassa in the integration's journal", () => {
  it("hands the journal its catalog and writes a created payment under the integration's source and instance", async () => {
    server.use(
      http.post(`${TKASSA_BASE_URL}/v2/Init`, () =>
        HttpResponse.json({ Success: true, ErrorCode: "0", Status: "NEW", PaymentId: "987654", OrderId: "payses_1", Amount: 150000 })
      )
    )
    const { provider, events, registerCatalog } = makeJournaledProvider(options, "main")

    await provider.initiatePayment({ amount: 1500, currency_code: "rub", data: { session_id: "payses_1" }, context: {} })

    expect(registerCatalog).toHaveBeenCalledWith("integration:tkassa", tkassaEvents, {
      translations: tkassaTranslations,
      package: { name: "@gorgo/medusa-payment-tkassa", version: expect.any(String) },
    })
    expect(events()).toEqual([
      expect.objectContaining({
        name: "payment.created",
        source: "integration:tkassa",
        instanceId: "main",
        attributes: expect.objectContaining({ vendor_payment_id: "987654", payment_session_id: "payses_1", amount: 1500, status: "NEW", receipt: false }),
      }),
    ])
  })

  it("writes a refusal T-Kassa answers with 200 as a failed request instead of a success", async () => {
    server.use(
      http.post(`${TKASSA_BASE_URL}/v2/Cancel`, () =>
        HttpResponse.json({ Success: false, ErrorCode: "1003", Message: "Неверный статус платежа", Details: "" })
      )
    )
    const { provider, events } = makeJournaledProvider()

    await provider.cancelPayment({ data: { PaymentId: "987654" } })

    expect(events()).toEqual([
      expect.objectContaining({
        name: "request.failed",
        level: "error",
        attributes: expect.objectContaining({ operation: "cancelPayment", vendor_payment_id: "987654", error_code: "1003", error: "Неверный статус платежа" }),
      }),
    ])
  })

  it("never writes the terminal's password, even when the client puts it into an error", async () => {
    const { provider, events } = makeJournaledProvider({ terminalKey: "", password: "s3cret-pass", capture: false })

    await expect(provider.cancelPayment({ data: { PaymentId: "987654" } })).rejects.toThrow()

    const written = JSON.stringify(events())
    expect(events().map((e) => e.name)).toEqual(["request.failed"])
    expect(written).not.toContain("s3cret-pass")
    expect(written).toContain("[redacted]")
  })

  it("writes a notification with a wrong signature as rejected", async () => {
    const { provider, events } = makeJournaledProvider()

    const result = await provider.getWebhookActionAndData({
      data: { TerminalKey: "TestTerminalKey", OrderId: "payses_1", Success: true, Status: "CONFIRMED", PaymentId: 987654, Amount: 150000, Token: "forged" },
      rawData: "",
      headers: {},
    })

    expect(result.action).toBe("not_supported")
    expect(events()).toEqual([
      expect.objectContaining({ name: "webhook.rejected", level: "warn", attributes: expect.objectContaining({ vendor_payment_id: "987654", reason: "bad_token" }) }),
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
    const missing = catalogKeys(tkassaEvents).filter((key) => !hasText(tkassaTranslations[lang], key))
    expect(missing).toEqual([])
  })
})
