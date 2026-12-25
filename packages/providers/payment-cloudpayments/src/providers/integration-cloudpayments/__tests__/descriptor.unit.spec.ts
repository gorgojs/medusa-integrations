import CloudPaymentsIntegrationProvider from "../services/cloudpayments-integration"

const descriptor = new (CloudPaymentsIntegrationProvider as any)({}, {}).descriptor

const keys = { publicId: "pk_test", apiSecret: "secret" }
const receipts = { ...keys, useReceipt: true, taxItemDefault: "22", taxShippingDefault: "22" }

/** The paths full validation complains about, the way the module assembles them. */
function issuePaths(config: Record<string, unknown>): string[] {
  const parsed = descriptor.optionsSchema.safeParse(config)
  const merged = parsed.success ? parsed.data : config
  const paths: string[] = parsed.success ? [] : parsed.error.issues.map((issue: any) => issue.path.join("."))
  for (const [id, def] of Object.entries<any>(descriptor.options)) {
    def.validate?.(merged[id], {
      options: merged,
      addIssue: (issue: { path?: string[] }) => paths.push((issue.path ?? [id]).join(".")),
    })
  }
  return paths
}

describe("CloudPayments descriptor validation", () => {
  it("accepts the keys alone", () => {
    expect(issuePaths(keys)).toEqual([])
  })

  it("rejects spaces around the Public ID", () => {
    expect(issuePaths({ ...keys, publicId: " pk_test " })).toEqual(["publicId"])
  })

  it("requires both VAT settings with receipts on", () => {
    expect(issuePaths({ ...keys, useReceipt: true })).toEqual(["taxItemDefault", "taxShippingDefault"])
  })

  it("requires the INN with receipts and prepayment", () => {
    expect(issuePaths({ ...receipts, receiptMode: "prepayment" })).toEqual(["inn"])
  })

  it("asks for nothing in prepayment mode with receipts off", () => {
    expect(issuePaths({ ...keys, useReceipt: false, receiptMode: "prepayment" })).toEqual([])
  })

  it.each(["7707083893", "500100732259"])("accepts the INN %s", (inn) => {
    expect(issuePaths({ ...receipts, receiptMode: "prepayment", inn })).toEqual([])
  })

  it("rejects an INN of 11 digits", () => {
    expect(issuePaths({ ...receipts, receiptMode: "prepayment", inn: "12345678901" })).toEqual(["inn"])
  })

  it("fills the defaults and reads number values sent as strings", () => {
    expect(descriptor.optionsSchema.parse({ ...keys, itemMethod: "7" })).toMatchObject({
      capture: true,
      useReceipt: false,
      itemObject: 1,
      itemMethod: 7,
      receiptMode: "single",
      postSaleReceiptOn: "delivery",
    })
  })
})

describe("CloudPayments testConnection", () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  const respond = (status: number, body: unknown) =>
    jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }))

  it("passes when CloudPayments accepts the keys", async () => {
    respond(200, { Success: true })

    await expect(descriptor.testConnection({ options: keys })).resolves.toEqual({
      status: "passed",
      message: "CloudPayments accepted the keys",
    })
  })

  it("fails on 401", async () => {
    respond(401, {})

    await expect(descriptor.testConnection({ options: keys })).resolves.toEqual({
      status: "failed",
      message: "Public ID or API Secret is wrong",
    })
  })

  it("names the HTTP status of another failure", async () => {
    respond(500, {})

    const result = await descriptor.testConnection({ options: keys })

    expect(result.status).toBe("failed")
    expect(result.message).toContain("HTTP 500")
  })

  it("fails on a dropped connection after one retry", async () => {
    const fetch = jest.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"))

    const result = await descriptor.testConnection({ options: keys })

    expect(result).toEqual({ status: "failed", message: "CloudPayments test failed: connection failed" })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it("fails without calling CloudPayments when a key is missing", async () => {
    const fetch = jest.spyOn(globalThis, "fetch")

    await expect(descriptor.testConnection({ options: { publicId: "pk_test" } })).resolves.toMatchObject({
      status: "failed",
    })
    expect(fetch).not.toHaveBeenCalled()
  })
})
