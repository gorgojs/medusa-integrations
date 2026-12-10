import { http, HttpResponse } from "msw"
import RobokassaService from "../../services/robokassa"
import { robokassaEvents, robokassaTranslations } from "../../journal-events"
import { stringToNumberHash } from "../../utils/string-to-number-hash"
import { ROBOKASSA_BASE_URL, makeLogger, server } from "./test-utils"

const RETRIEVE_URL = `${ROBOKASSA_BASE_URL}/Merchant/WebService/Service.asmx/OpStateExt`
const CAPTURE_URL = `${ROBOKASSA_BASE_URL}/Merchant/Payment/Confirm`

const options = {
  merchantLogin: "test_login",
  hashAlgorithm: "md5",
  password1: "s3cret-pass1",
  password2: "s3cret-pass2",
  capture: true,
} as any

/** The provider as Medusa builds it: a cradle with the logger and, here, the journal in it. */
function makeJournaledProvider(opts = options, instanceId?: string) {
  const emit = jest.fn((_event: any) => "id")
  const registerCatalog = jest.fn()
  const cradle = { logger: makeLogger(), gorgoEventLog: { emit, registerCatalog } }
  const provider = new (RobokassaService as any)(cradle, instanceId ? { id: instanceId } : {})
  provider.resolveOptions = async () => opts
  const events = () => emit.mock.calls.map(([e]) => e)
  return { provider, events, registerCatalog }
}

function xml(resultCode: number, stateCode: number, description = "OK") {
  return http.post(RETRIEVE_URL, () =>
    new HttpResponse(
      `<?xml version="1.0" encoding="utf-8"?>
<OperationStateResponse>
  <Result><Code>${resultCode}</Code><Description>${description}</Description></Result>
  <State><Code>${stateCode}</Code></State>
</OperationStateResponse>`,
      { headers: { "Content-Type": "text/xml; charset=utf-8" } }
    )
  )
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

describe("Robokassa in the integration's journal", () => {
  it("hands the journal its catalog and writes a created payment under the integration's source and instance", async () => {
    const { provider, events, registerCatalog } = makeJournaledProvider(options, "main")

    await provider.initiatePayment({ amount: 1500, currency_code: "rub", data: { session_id: "payses_1" }, context: { idempotency_key: "idem-1" } })

    expect(registerCatalog).toHaveBeenCalledWith("integration:robokassa", robokassaEvents, {
      translations: robokassaTranslations,
      package: { name: "@gorgo/medusa-payment-robokassa", version: expect.any(String) },
    })
    expect(events()).toEqual([
      expect.objectContaining({
        name: "payment.created",
        source: "integration:robokassa",
        instanceId: "main",
        attributes: expect.objectContaining({
          vendor_payment_id: stringToNumberHash("idem-1").toString(),
          payment_session_id: "payses_1",
          amount: 1500,
          currency: "rub",
          receipt: false,
          two_step: false,
        }),
      }),
    ])
    expect(JSON.stringify(events())).not.toContain("s3cret-pass1")
  })

  it("writes a capture with its invoice and amount", async () => {
    server.use(http.post(CAPTURE_URL, () => HttpResponse.json({ ok: true })))
    const { provider, events } = makeJournaledProvider()

    await provider.capturePayment({ data: { InvoiceID: "12345", OutSum: "15.00", Shp_SessionID: "payses_1" } })

    expect(events()).toEqual([
      expect.objectContaining({
        name: "payment.captured",
        attributes: expect.objectContaining({ vendor_payment_id: "12345", payment_session_id: "payses_1", amount: 15 }),
      }),
    ])
  })

  it("writes a failed capture with the HTTP status", async () => {
    server.use(http.post(CAPTURE_URL, () => HttpResponse.json({ code: "BAD", description: "nope" }, { status: 500 })))
    const { provider, events } = makeJournaledProvider()

    await expect(provider.capturePayment({ data: { InvoiceID: "12345", OutSum: "15.00" } })).rejects.toThrow()

    expect(events()).toEqual([
      expect.objectContaining({
        name: "request.failed",
        level: "error",
        attributes: expect.objectContaining({ operation: "capturePayment", vendor_payment_id: "12345", http_status: "500", error_code: "BAD" }),
      }),
    ])
  })

  it("writes Robokassa's result code once when a status check is refused", async () => {
    server.use(xml(3, 0, "Invoice not found"))
    const { provider, events } = makeJournaledProvider()

    await expect(provider.getPaymentStatus({ data: { InvoiceID: "12345" } })).rejects.toThrow(/Robokassa error 3/)

    expect(events()).toEqual([
      expect.objectContaining({
        name: "request.failed",
        attributes: expect.objectContaining({ operation: "getPaymentStatus", vendor_payment_id: "12345", error_code: "3" }),
      }),
    ])
  })

  it("writes a status check, and an authorized payment", async () => {
    server.use(xml(0, 100))
    const { provider, events } = makeJournaledProvider()

    await provider.authorizePayment({ data: { InvoiceID: "12345", Shp_SessionID: "payses_1" } })

    expect(events().map((e) => [e.name, e.level])).toEqual([
      ["payment.status_checked", "debug"],
      ["payment.authorized", "info"],
    ])
    expect(events()[1].attributes).toEqual(expect.objectContaining({ vendor_payment_id: "12345", payment_session_id: "payses_1", state: "100", status: "captured" }))
  })

  it("warns about a state the provider does not know", async () => {
    server.use(xml(0, 999))
    const { provider, events } = makeJournaledProvider()

    await provider.getPaymentStatus({ data: { InvoiceID: "12345" } })

    expect(events()).toEqual([
      expect.objectContaining({ name: "payment.status_unexpected", level: "warn", attributes: expect.objectContaining({ state: "999" }) }),
    ])
  })

  it("warns that a refund is not sent to Robokassa without Password #3", async () => {
    const { provider, events } = makeJournaledProvider()

    await provider.refundPayment({ amount: 5, data: { InvoiceID: "12345" } })

    expect(events()).toEqual([
      expect.objectContaining({
        name: "operation.not_supported",
        level: "warn",
        attributes: expect.objectContaining({ operation: "refundPayment", vendor_payment_id: "12345", amount: 5, reason: "no_password3" }),
      }),
    ])
  })

  it("writes a notification with a wrong signature as rejected", async () => {
    const { provider, events } = makeJournaledProvider()

    const result = await provider.getWebhookActionAndData({
      data: { OutSum: "15.00", InvId: "12345", Shp_SessionID: "payses_1", SignatureValue: "forged" },
      rawData: "",
      headers: {},
    })

    expect(result.action).toBe("not_supported")
    expect(events()).toEqual([
      expect.objectContaining({ name: "webhook.rejected", level: "warn", attributes: expect.objectContaining({ vendor_payment_id: "12345", reason: "bad_signature" }) }),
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
  const parts = key.split(".")
  const leaf = parts.pop()!
  const parent = parts.reduce((node, part) => node?.[part], tree)
  return !!parent && typeof parent[leaf] === "string"
}

describe("the event log's texts", () => {
  it.each(["en", "ru"] as const)("has a %s text for every key of the catalog", (lang) => {
    const missing = catalogKeys(robokassaEvents).filter((key) => !hasText(robokassaTranslations[lang], key))
    expect(missing).toEqual([])
  })
})
