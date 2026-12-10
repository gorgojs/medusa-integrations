import { http, HttpResponse } from "msw"
import { createHash, createHmac } from "crypto"
import { MedusaError } from "@medusajs/framework/utils"
import RobokassaService from "../../services/robokassa"
import { ROBOKASSA_BASE_URL, captureRequest, makeLogger, server, type CapturedRequest } from "./test-utils"

const REFUND_URL = "https://services.robokassa.ru/RefundService/Refund/Create"
const CANCEL_URL = `${ROBOKASSA_BASE_URL}/Merchant/Payment/Cancel`
const RETRIEVE_URL = `${ROBOKASSA_BASE_URL}/Merchant/WebService/Service.asmx/OpStateExt`

const PASSWORD3 = "test-password3"
const options = {
  merchantLogin: "test_login",
  hashAlgorithm: "md5",
  password1: "test_password1",
  password2: "test_password2",
  password3: PASSWORD3,
} as any

function makeJournaledProvider(opts: Record<string, any> = options) {
  const emit = jest.fn((_event: any) => "id")
  const cradle = { logger: makeLogger(), gorgoEventLog: { emit, registerCatalog: jest.fn() } }
  const provider = new (RobokassaService as any)(cradle, {})
  provider.resolveOptions = async () => opts
  const events = () => emit.mock.calls.map(([e]) => e)
  return { provider, events }
}

const fromBase64Url = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"))

/** The JWT a refund request carries: its parts decoded and its signature checked against Password #3. */
function decodeJwt(body: unknown) {
  expect(typeof body).toBe("string")
  const [header, payload, signature] = (body as string).split(".")
  const expected = createHmac("sha256", PASSWORD3).update(`${header}.${payload}`).digest("base64url")
  return { header: fromBase64Url(header), payload: fromBase64Url(payload), signatureValid: signature === expected }
}

const paidData = {
  InvoiceID: "12345",
  OutSum: "1500.00",
  Shp_SessionID: "payses_1",
  response: { Result: { Code: 0 }, State: { Code: 100 }, Info: { OpKey: "OPKEY-1" } },
}

const receipt = JSON.stringify({
  sno: "osn",
  items: [
    { name: "T-shirt (M)", quantity: 2, cost: 500, sum: 1000, payment_method: "full_payment", payment_object: "commodity", tax: "vat20" },
    { name: "Courier", quantity: 1, cost: 500, sum: 500, payment_method: "full_payment", payment_object: "service", tax: "none" },
  ],
})

beforeAll(() => server.listen({ onUnhandledRequest: "error" }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

describe("refundPayment", () => {
  it("sends a full refund as a JWT signed with Password #3, with the receipt's items, and keeps the request id", async () => {
    let captured: CapturedRequest | undefined
    server.use(http.post(REFUND_URL, async ({ request }) => {
      captured = await captureRequest(request)
      return HttpResponse.json({ success: true, message: null, requestId: "req-1" })
    }))
    const { provider, events } = makeJournaledProvider()

    const result = await provider.refundPayment({ amount: 1500, data: { ...paidData, Receipt: receipt } })

    const jwt = decodeJwt(captured!.body)
    expect(jwt.signatureValid).toBe(true)
    expect(jwt.header).toEqual({ alg: "HS256", typ: "JWT" })
    expect(jwt.payload).toEqual({
      OpKey: "OPKEY-1",
      InvoiceItems: [
        { Name: "T-shirt (M)", Quantity: 2, Cost: 500, Tax: "vat20", PaymentMethod: "full_payment", PaymentObject: "commodity" },
        { Name: "Courier", Quantity: 1, Cost: 500, Tax: "none", PaymentMethod: "full_payment", PaymentObject: "service" },
      ],
    })
    expect(result.data.refunds).toEqual([{ requestId: "req-1", amount: 1500, partial: false, receipt: true }])
    expect(result.data.OpKey).toBe("OPKEY-1")
    expect(events()).toEqual([
      expect.objectContaining({
        name: "payment.refund_requested",
        attributes: expect.objectContaining({ vendor_payment_id: "12345", amount: 1500, refund_request_id: "req-1", partial: false, receipt: true }),
      }),
    ])
    expect(JSON.stringify(events())).not.toContain(PASSWORD3)
  })

  it("sends a partial refund with RefundSum and no items, appends to earlier refunds, and warns about the missing receipt", async () => {
    let captured: CapturedRequest | undefined
    server.use(http.post(REFUND_URL, async ({ request }) => {
      captured = await captureRequest(request)
      return HttpResponse.json({ success: true, message: null, requestId: "req-2" })
    }))
    const { provider, events } = makeJournaledProvider({ ...options, useReceipt: true })

    const result = await provider.refundPayment({
      amount: { numeric: 300 },
      data: { ...paidData, Receipt: receipt, refunds: [{ requestId: "req-1", amount: 100 }] },
    })

    expect(decodeJwt(captured!.body).payload).toEqual({ OpKey: "OPKEY-1", RefundSum: 300 })
    expect(result.data.refunds).toEqual([
      { requestId: "req-1", amount: 100 },
      { requestId: "req-2", amount: 300, partial: true, receipt: false },
    ])
    expect(events().map((e) => [e.name, e.level])).toEqual([
      ["payment.refund_requested", "info"],
      ["payment.refund_without_receipt", "warn"],
    ])
  })

  it("asks OpStateExt for the OpKey when the payment data has none", async () => {
    let captured: CapturedRequest | undefined
    server.use(
      http.post(RETRIEVE_URL, () => new HttpResponse(
        `<?xml version="1.0" encoding="utf-8"?>
<OperationStateResponse>
  <Result><Code>0</Code></Result>
  <State><Code>100</Code></State>
  <Info><OpKey>OPKEY-FETCHED</OpKey></Info>
</OperationStateResponse>`,
        { headers: { "Content-Type": "text/xml; charset=utf-8" } }
      )),
      http.post(REFUND_URL, async ({ request }) => {
        captured = await captureRequest(request)
        return HttpResponse.json({ success: true, message: null, requestId: "req-3" })
      })
    )
    const { provider } = makeJournaledProvider()

    const result = await provider.refundPayment({ amount: 1500, data: { InvoiceID: "12345", OutSum: "1500.00" } })

    expect(decodeJwt(captured!.body).payload).toEqual({ OpKey: "OPKEY-FETCHED" })
    expect(result.data.OpKey).toBe("OPKEY-FETCHED")
  })

  it("throws a Medusa error and writes Robokassa's message when the refund is refused", async () => {
    server.use(http.post(REFUND_URL, () => HttpResponse.json({ success: false, message: "NotEnoughOperationFunds", requestId: null })))
    const { provider, events } = makeJournaledProvider()

    const error = await provider.refundPayment({ amount: 1500, data: paidData }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(MedusaError)
    expect(error.type).toBe(MedusaError.Types.UNEXPECTED_STATE)
    expect(error.message).toMatch(/NotEnoughOperationFunds/)
    expect(events()).toEqual([
      expect.objectContaining({
        name: "request.failed",
        attributes: expect.objectContaining({ operation: "refundPayment", vendor_payment_id: "12345", error_code: "NotEnoughOperationFunds" }),
      }),
    ])
  })

  it("maps a 401 (wrong Password #3 or Refund API off) to an invalid-data Medusa error", async () => {
    server.use(http.post(REFUND_URL, () => HttpResponse.json(
      { success: false, message: "Signature key is not exists or partner have not access to API", requestId: null },
      { status: 401 }
    )))
    const { provider, events } = makeJournaledProvider()

    const error = await provider.refundPayment({ amount: 1500, data: paidData }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(MedusaError)
    expect(error.type).toBe(MedusaError.Types.INVALID_DATA)
    expect(error.message).toMatch(/401 Signature key is not exists/)
    expect(events()[0].attributes).toEqual(expect.objectContaining({ operation: "refundPayment", http_status: "401" }))
  })

  it.each([
    ["Password #3 is not set", { ...options, password3: undefined }, "no_password3"],
    ["test mode is on", { ...options, isTest: true }, "test_mode"],
  ])("only warns, without any HTTP call, when %s", async (_case, opts, reason) => {
    const { provider, events } = makeJournaledProvider(opts)
    const input = { amount: 1500, data: paidData }

    const result = await provider.refundPayment(input)

    expect(result).toEqual(input)
    expect(events()).toEqual([
      expect.objectContaining({
        name: "operation.not_supported",
        level: "warn",
        attributes: expect.objectContaining({ operation: "refundPayment", vendor_payment_id: "12345", amount: 1500, reason }),
      }),
    ])
  })
})

describe("cancelPayment", () => {
  const heldData = {
    InvoiceID: "12345",
    OutSum: "1500.00",
    Shp_SessionID: "payses_1",
    StepByStep: "true",
    response: { Result: { Code: 0 }, State: { Code: 20 } },
  }

  it("releases a hold through Payment/Cancel, signed MerchantLogin::InvoiceID:Password#1", async () => {
    let captured: CapturedRequest | undefined
    server.use(http.post(CANCEL_URL, async ({ request }) => {
      captured = await captureRequest(request)
      return HttpResponse.json("success: true")
    }))
    const { provider, events } = makeJournaledProvider()

    const result = await provider.cancelPayment({ data: heldData })

    const form = new URLSearchParams(captured!.body)
    expect(Object.fromEntries(form)).toEqual({
      MerchantLogin: "test_login",
      InvoiceID: "12345",
      OutSum: "1500.00",
      SignatureValue: createHash("md5").update("test_login::12345:test_password1").digest("hex"),
    })
    expect(result.data.canceled).toBe(true)
    expect(events()).toEqual([
      expect.objectContaining({ name: "payment.canceled", attributes: expect.objectContaining({ vendor_payment_id: "12345", amount: 1500 }) }),
    ])
  })

  it("throws a Medusa error when Robokassa answers success: false", async () => {
    server.use(http.post(CANCEL_URL, () => HttpResponse.json("success: false")))
    const { provider, events } = makeJournaledProvider()

    const error = await provider.cancelPayment({ data: heldData }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(MedusaError)
    expect(events()).toEqual([
      expect.objectContaining({ name: "request.failed", attributes: expect.objectContaining({ operation: "cancelPayment", vendor_payment_id: "12345" }) }),
    ])
  })

  it("does nothing, silently, for a hold payment that was never paid", async () => {
    const { provider, events } = makeJournaledProvider()
    const input = { data: { ...heldData, response: undefined } }

    expect(await provider.cancelPayment(input)).toEqual(input)
    expect(events()).toEqual([])
  })

  it("does nothing, silently, for a one-stage payment that was never paid", async () => {
    const { provider, events } = makeJournaledProvider()
    const input = { data: { InvoiceID: "12345", OutSum: "1500.00" } }

    expect(await provider.cancelPayment(input)).toEqual(input)
    expect(events()).toEqual([])
  })

  it("warns that a payment debited in one stage cannot be cancelled, only refunded", async () => {
    const { provider, events } = makeJournaledProvider()
    const input = { data: paidData }

    expect(await provider.cancelPayment(input)).toEqual(input)
    expect(events()).toEqual([
      expect.objectContaining({
        name: "operation.not_supported",
        level: "warn",
        attributes: expect.objectContaining({ operation: "cancelPayment", vendor_payment_id: "12345", reason: "paid_without_hold" }),
      }),
    ])
  })

  it("warns instead of calling Robokassa for a hold in test mode", async () => {
    const { provider, events } = makeJournaledProvider({ ...options, isTest: true })
    const input = { data: heldData }

    expect(await provider.cancelPayment(input)).toEqual(input)
    expect(events()).toEqual([
      expect.objectContaining({ name: "operation.not_supported", attributes: expect.objectContaining({ reason: "test_mode" }) }),
    ])
  })
})
