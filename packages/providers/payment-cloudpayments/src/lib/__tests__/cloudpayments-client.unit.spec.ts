import { MedusaError } from "@medusajs/framework/utils"
import { CloudPaymentsApiError, createCloudPaymentsClient } from "../cloudpayments-client"

type Reply = { status?: number; body?: unknown; text?: string; throws?: Error }

function makeLogger() {
  const lines: string[] = []
  const record = (message: string) => lines.push(message)
  return {
    lines,
    logger: { debug: jest.fn(record), info: jest.fn(record), warn: jest.fn(record), error: jest.fn(record) } as any,
  }
}

function setup(replies: Reply[]) {
  const calls: { url: string; init: RequestInit }[] = []
  const fetch = jest.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const reply = replies.shift() ?? { status: 200, body: { Success: true, Message: null } }
    if (reply.throws) {
      throw reply.throws
    }
    return new Response(reply.text ?? JSON.stringify(reply.body), { status: reply.status ?? 200 })
  })
  const { logger, lines } = makeLogger()
  const client = createCloudPaymentsClient(
    { publicId: "pk_test", apiSecret: "very_secret" },
    { logger, fetch: fetch as any, retryDelayMs: 0 }
  )
  return { client, calls, fetch, logger, lines }
}

const headersOf = (init: RequestInit) => init.headers as Record<string, string>

const TRANSACTION = {
  TransactionId: 1001,
  Amount: 100,
  Currency: "RUB",
  InvoiceId: "payses_1",
  Status: "Completed",
  Token: "tk_secret_token",
  CardFirstSix: "424242",
  Email: "buyer@example.com",
}

describe("CloudPayments client", () => {
  it("sends Basic Auth, a JSON body and the user agent", async () => {
    const { client, calls } = setup([{ body: { Success: true, Message: "guid" } }])
    await client.test()
    expect(calls[0].url).toBe("https://api.cloudpayments.ru/test")
    const headers = headersOf(calls[0].init)
    expect(headers.Authorization).toBe(`Basic ${Buffer.from("pk_test:very_secret").toString("base64")}`)
    expect(headers["Content-Type"]).toBe("application/json")
    expect(headers["User-Agent"]).toMatch(/^GorgoMedusaCloudPayments\//)
    expect(headers["X-Request-ID"]).toBeUndefined()
    expect(calls[0].init.method).toBe("POST")
  })

  it("sends X-Request-ID only with a key and equal to it (К6)", async () => {
    const { client, calls } = setup([
      { body: { Success: true, Message: null } },
      { body: { Success: true, Message: null, Model: { TransactionId: 2002 } } },
      { body: { Success: true, Message: null, Model: TRANSACTION } },
    ])
    await client.confirm({ transactionId: 1001, amount: 100 }, "capt_1")
    await client.refund({ transactionId: 1001, amount: 30, jsonData: { cloudPayments: { customerReceipt: { items: [], amounts: { electronic: 30 } } } } }, "ref_1")
    await client.getPayment(1001)
    expect(headersOf(calls[0].init)["X-Request-ID"]).toBe("capt_1")
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ TransactionId: 1001, Amount: 100 })
    expect(headersOf(calls[1].init)["X-Request-ID"]).toBe("ref_1")
    expect(JSON.parse(calls[1].init.body as string).JsonData.cloudPayments.customerReceipt.amounts.electronic).toBe(30)
    expect(headersOf(calls[2].init)["X-Request-ID"]).toBeUndefined()
  })

  it("never sends a money call without a key", async () => {
    const { client, fetch } = setup([])
    await expect(client.confirm({ transactionId: 1, amount: 1 }, "")).rejects.toThrow("needs an idempotency key")
    await expect(client.void(1, undefined as any)).rejects.toThrow("needs an idempotency key")
    await expect(client.createReceipt({ Inn: "1", Type: "Income", CustomerReceipt: { items: [], amounts: { electronic: 0 } } }, "")).rejects.toThrow()
    expect(fetch).not.toHaveBeenCalled()
  })

  it("turns 401 into UNAUTHORIZED", async () => {
    const { client } = setup([{ status: 401, text: "" }])
    await expect(client.test()).rejects.toMatchObject({ type: MedusaError.Types.UNAUTHORIZED, status: 401 })
  })

  it("retries a read once after 429 and a dropped connection", async () => {
    const { client, fetch } = setup([{ status: 429, text: "" }, { body: { Success: true, Model: TRANSACTION } }])
    await expect(client.getPayment(1001)).resolves.toMatchObject({ TransactionId: 1001 })
    expect(fetch).toHaveBeenCalledTimes(2)

    const second = setup([{ throws: new TypeError("fetch failed") }, { body: { Success: true, Model: { TransactionId: 5 } } }])
    await expect(second.client.refund({ transactionId: 1, amount: 1 }, "ref_1")).resolves.toEqual({ TransactionId: 5 })
    expect(second.fetch).toHaveBeenCalledTimes(2)
    expect(headersOf(second.calls[1].init)["X-Request-ID"]).toBe("ref_1")
  })

  it("gives up after one retry", async () => {
    const { client, fetch } = setup([{ status: 429, text: "" }, { status: 429, text: "" }])
    await expect(client.test()).rejects.toMatchObject({ type: MedusaError.Types.UNEXPECTED_STATE, code: "cloudpayments_429" })
    expect(fetch).toHaveBeenCalledTimes(2)

    const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" })
    const second = setup([{ throws: timeout }, { throws: timeout }])
    await expect(second.client.findPayment("payses_1")).rejects.toMatchObject({ code: "cloudpayments_unreachable" })
  })

  it("does not retry 5xx and reports it", async () => {
    const { client, fetch } = setup([{ status: 502, text: "Bad gateway" }])
    await expect(client.void(1, "pay_1")).rejects.toMatchObject({ type: MedusaError.Types.UNEXPECTED_STATE, code: "cloudpayments_502" })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("treats any response without Success: true as an error (К7)", async () => {
    const { client } = setup([{ body: { Message: "no success field" } }])
    await expect(client.confirm({ transactionId: 1, amount: 1 }, "capt_1")).rejects.toMatchObject({ type: MedusaError.Types.UNEXPECTED_STATE })

    const second = setup([{ body: { Success: false, Message: "Invalid Amount value" } }])
    await expect(second.client.confirm({ transactionId: 1, amount: 1 }, "capt_1")).rejects.toMatchObject({
      type: MedusaError.Types.INVALID_DATA,
      vendorMessage: "Invalid Amount value",
    })
  })

  it("carries the decline reason of a money call", async () => {
    const { client } = setup([
      { body: { Success: false, Message: null, Model: { TransactionId: 1, ReasonCode: 5051, Reason: "InsufficientFunds", CardHolderMessage: "Недостаточно средств" } } },
    ])
    const error = await client.refund({ transactionId: 1, amount: 1 }, "ref_1").catch((e) => e)
    expect(error).toBeInstanceOf(CloudPaymentsApiError)
    expect(error).toMatchObject({ type: MedusaError.Types.INVALID_DATA, reasonCode: 5051, cardHolderMessage: "Недостаточно средств" })
    expect(error.message).toContain("ReasonCode 5051")
  })

  it("returns a declined token charge as a result", async () => {
    const { client } = setup([
      { body: { Success: false, Message: null, Model: { ...TRANSACTION, Status: "Declined", ReasonCode: 5051 } } },
    ])
    const result = await client.chargeToken(
      { Amount: 100, Currency: "RUB", AccountId: "cus_1", Token: "tk", InvoiceId: "payses_1", TrInitiatorCode: 1 },
      "charge",
      "payses_1"
    )
    expect(result).toMatchObject({ success: false, transaction: { Status: "Declined", ReasonCode: 5051 } })
  })

  it("finds nothing as null and a declined transaction as the transaction", async () => {
    const { client } = setup([
      { body: { Success: false, Message: "Not found" } },
      { body: { Success: false, Message: "Declined", Model: { ...TRANSACTION, Status: "Declined" } } },
      { body: { Success: false, Message: "Something else" } },
    ])
    await expect(client.findPayment("payses_x")).resolves.toBeNull()
    await expect(client.findPayment("payses_1")).resolves.toMatchObject({ Status: "Declined" })
    await expect(client.findPayment("payses_2")).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA })
  })

  it("warns on a body that is not JSON", async () => {
    const { client, logger } = setup([{ status: 200, text: "<html>" }])
    await expect(client.test()).rejects.toMatchObject({ type: MedusaError.Types.UNEXPECTED_STATE })
    expect(logger.warn).toHaveBeenCalled()
  })

  it("fails a refund without the refund's transaction id", async () => {
    const { client } = setup([{ body: { Success: true, Message: null } }])
    await expect(client.refund({ transactionId: 1, amount: 1 }, "ref_1")).rejects.toMatchObject({ code: "cloudpayments_no_refund_id" })
  })

  it("returns the receipt id of /kkt/receipt", async () => {
    const { client, calls } = setup([{ body: { Success: true, Message: "Queued", Model: { Id: "rcpt_1" } } }])
    await expect(
      client.createReceipt({ Inn: "7708806062", Type: "Income", InvoiceId: "payses_1", CustomerReceipt: { items: [], amounts: { electronic: 0, advancePayment: 1 } } }, "post-sale-pay_1")
    ).resolves.toEqual({ receiptId: "rcpt_1" })
    expect(calls[0].url).toBe("https://api.cloudpayments.ru/kkt/receipt")
  })

  it("keeps the secret, the token and the buyer's contacts out of the logs", async () => {
    const { client, lines } = setup([
      { body: { Success: true, Model: TRANSACTION } },
      { status: 401, text: "" },
      { body: { Success: true, Model: TRANSACTION } },
    ])
    await client.getPayment(1001)
    await client.test().catch(() => undefined)
    await client.chargeToken(
      { Amount: 1, Currency: "RUB", AccountId: "cus_1", Token: "tk_secret_token", InvoiceId: "payses_1", Email: "buyer@example.com", TrInitiatorCode: 1 },
      "auth",
      "payses_1"
    )
    const log = lines.join("\n")
    expect(log).toContain("getPayment")
    for (const secret of ["very_secret", Buffer.from("pk_test:very_secret").toString("base64"), "Authorization", "tk_secret_token", "buyer@example.com", "424242"]) {
      expect(log).not.toContain(secret)
    }
  })
})
