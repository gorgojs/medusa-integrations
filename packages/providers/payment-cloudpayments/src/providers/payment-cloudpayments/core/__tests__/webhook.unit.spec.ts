import { PaymentActions } from "@medusajs/framework/utils"
import { payFields, signed } from "../../../../lib/__tests__/notification-fixtures"
import { API_SECRET, makeProvider, SESSION_ID, sessionData } from "./test-utils"

function setup(sessionOverrides: Record<string, unknown> = {}) {
  const { provider, logger } = makeProvider()
  provider.getSession = jest.fn().mockResolvedValue({
    id: SESSION_ID,
    provider_id: "pp_cloudpayments_cloudpayments",
    amount: 1300,
    currency_code: "rub",
    status: "pending",
    data: sessionData(),
    ...sessionOverrides,
  })
  return { provider, logger }
}

function payload(fields: Record<string, string>, secret = API_SECRET) {
  const request = signed(fields, secret)
  return { data: request.fields, rawData: request.raw, headers: request.headers }
}

describe("CloudPaymentsBase.getWebhookActionAndData", () => {
  it("turns a Completed Pay into captured with the session and the amount", async () => {
    const { provider } = setup()
    await expect(provider.getWebhookActionAndData(payload(payFields()))).resolves.toEqual({
      action: PaymentActions.SUCCESSFUL,
      data: { session_id: SESSION_ID, amount: 1300 },
    })
    expect(provider.getSession).toHaveBeenCalledWith(SESSION_ID)
  })

  it("turns an Authorized Pay into authorized", async () => {
    const { provider } = setup()
    const result = await provider.getWebhookActionAndData(payload(payFields({ Status: "Authorized" })))
    expect(result).toEqual({ action: PaymentActions.AUTHORIZED, data: { session_id: SESSION_ID, amount: 1300 } })
  })

  it("turns a Confirm, which has no OperationType, into captured", async () => {
    const { provider } = setup()
    const confirm = payFields({ OperationType: undefined, Status: "Completed" })
    const result = await provider.getWebhookActionAndData(payload(confirm))
    expect(result.action).toBe(PaymentActions.SUCCESSFUL)
  })

  it("is not_supported when another secret signed it", async () => {
    const { provider, logger } = setup()
    const result = await provider.getWebhookActionAndData(payload(payFields(), "another_secret"))
    expect(result).toEqual({ action: PaymentActions.NOT_SUPPORTED })
    expect(provider.getSession).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalled()
  })

  it("is not_supported without a raw body or a signature header", async () => {
    const { provider } = setup()
    const request = payload(payFields())
    await expect(provider.getWebhookActionAndData({ ...request, rawData: undefined })).resolves.toEqual({
      action: PaymentActions.NOT_SUPPORTED,
    })
    await expect(provider.getWebhookActionAndData({ ...request, headers: {} })).resolves.toEqual({
      action: PaymentActions.NOT_SUPPORTED,
    })
  })

  it("is not_supported without an InvoiceId", async () => {
    const { provider } = setup()
    const result = await provider.getWebhookActionAndData(payload(payFields({ InvoiceId: undefined })))
    expect(result).toEqual({ action: PaymentActions.NOT_SUPPORTED })
  })

  it("is not_supported for a Refund operation", async () => {
    const { provider } = setup()
    const result = await provider.getWebhookActionAndData(payload(payFields({ OperationType: "Refund" })))
    expect(result).toEqual({ action: PaymentActions.NOT_SUPPORTED })
  })

  it("is not_supported for a Declined status", async () => {
    const { provider } = setup()
    const result = await provider.getWebhookActionAndData(payload(payFields({ Status: "Declined" })))
    expect(result).toEqual({ action: PaymentActions.NOT_SUPPORTED })
  })

  it("fails when the amount differs from the session", async () => {
    const { provider, logger } = setup()
    const result = await provider.getWebhookActionAndData(payload(payFields({ Amount: "1.00" })))
    expect(result).toEqual({ action: PaymentActions.FAILED, data: { session_id: SESSION_ID, amount: 1 } })
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("1001"))
  })

  it("fails when the currency differs from the session", async () => {
    const { provider } = setup()
    const result = await provider.getWebhookActionAndData(payload(payFields({ Currency: "USD" })))
    expect(result.action).toBe(PaymentActions.FAILED)
  })

  it("fails when the session is gone", async () => {
    const { provider } = setup()
    provider.getSession.mockResolvedValue(null)
    const result = await provider.getWebhookActionAndData(payload(payFields()))
    expect(result.action).toBe(PaymentActions.FAILED)
  })

  it("reads a raw body that went through the event bus as { type: Buffer, data }", async () => {
    const { provider } = setup()
    const request = payload(payFields())
    const serialized = JSON.parse(JSON.stringify(request.rawData))
    expect(serialized.type).toBe("Buffer")
    const result = await provider.getWebhookActionAndData({ ...request, rawData: serialized })
    expect(result.action).toBe(PaymentActions.SUCCESSFUL)
  })

  it("accepts the X-Content-HMAC signature alone", async () => {
    const { provider } = setup()
    const request = payload(payFields())
    const result = await provider.getWebhookActionAndData({
      ...request,
      headers: { "x-content-hmac": request.headers["x-content-hmac"] },
    })
    expect(result.action).toBe(PaymentActions.SUCCESSFUL)
  })

  it("reads numbers from a JSON body", async () => {
    const { provider } = setup()
    const request = payload(payFields())
    const result = await provider.getWebhookActionAndData({
      ...request,
      data: { ...request.data, TransactionId: 1001, Amount: 1300 },
    })
    expect(result).toEqual({ action: PaymentActions.SUCCESSFUL, data: { session_id: SESSION_ID, amount: 1300 } })
  })

  it("passes on a failure to read the settings", async () => {
    const { provider, logger } = setup()
    provider.resolveOptions.mockRejectedValue(new Error("not configured"))
    await expect(provider.getWebhookActionAndData(payload(payFields()))).rejects.toThrow("not configured")
    expect(logger.error).toHaveBeenCalled()
  })
})
