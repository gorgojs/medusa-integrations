/**
 * The client against a real CloudPayments test site. Runs only with the site's keys in
 * `CI_CLOUDPAYMENTS_PUBLIC_ID` and `CI_CLOUDPAYMENTS_API_SECRET`; charges nothing.
 */
import { createCloudPaymentsClient } from "@gorgo/medusa-payment-cloudpayments/lib/cloudpayments-client"

jest.setTimeout(90 * 1000)

const publicId = process.env.CI_CLOUDPAYMENTS_PUBLIC_ID?.trim()
const apiSecret = process.env.CI_CLOUDPAYMENTS_API_SECRET?.trim()
const contract = publicId && apiSecret ? describe : describe.skip

contract("CloudPayments test site", () => {
  const logger = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} } as any
  const client = () => createCloudPaymentsClient({ publicId: publicId!, apiSecret: apiSecret! }, { logger })

  it("accepts the keys on /test", async () => {
    await expect(client().test()).resolves.toBeUndefined()
  })

  it("answers Not found on /payments/find for an invoice id it never saw", async () => {
    await expect(client().findPayment(`payses_contract_${Date.now()}`)).resolves.toBeNull()
  })
})
