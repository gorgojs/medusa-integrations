import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import nock from "nock"
import {
  createAdminHeaders,
  createCloudPaymentsCart,
  createStoreHeaders,
  mockCloudPayments,
  mockCloudPaymentsNetwork,
  PROVIDER_ID,
  restoreCloudPaymentsNetwork,
  SECOND_PROVIDER_ID,
} from "../utils/fixtures"
import { KEYS, seedCloudPaymentsIntegration } from "../utils/seed-cloudpayments"

jest.setTimeout(180 * 1000)

beforeAll(() => mockCloudPaymentsNetwork())
afterAll(() => restoreCloudPaymentsNetwork())

medusaIntegrationTestRunner({
  inApp: true,
  env: {},
  testSuite: ({ api, getContainer }) => {
    describe("CloudPayments payment provider", () => {
      let storeHeaders: Record<string, string>

      beforeEach(async () => {
        const adminHeaders = await createAdminHeaders(getContainer())
        storeHeaders = await createStoreHeaders(api, adminHeaders)
      })
      afterEach(() => {
        nock.abortPendingRequests()
        nock.cleanAll()
      })

      const createSession = async (collectionId: string, data: Record<string, unknown> = {}, providerId = PROVIDER_ID) => {
        const res = await api.post(
          `/store/payment-collections/${collectionId}/payment-sessions`,
          { provider_id: providerId, data },
          { headers: storeHeaders, validateStatus: () => true }
        )
        if (res.status !== 200) {
          throw new Error(`payment session: ${res.status} ${JSON.stringify(res.data)}`)
        }
        return { session: res.data.payment_collection.payment_sessions[0], body: JSON.stringify(res.data) }
      }

      it("registers both providers in the Payment module", async () => {
        const paymentModule: any = getContainer().resolve(Modules.PAYMENT)
        const providers = await paymentModule.listPaymentProviders()

        expect(providers.map((p: any) => p.id)).toEqual(expect.arrayContaining([PROVIDER_ID, SECOND_PROVIDER_ID]))
      })

      it("gives the storefront the widget parameters of a signed-up customer, without the API Secret", async () => {
        await seedCloudPaymentsIntegration(getContainer())
        const cloudpayments = mockCloudPayments()
        const { cartId, collectionId, customerId } = await createCloudPaymentsCart(getContainer(), { customer: true })

        const { session, body } = await createSession(collectionId)

        expect(session.data.widget).toEqual({
          publicTerminalId: KEYS["cloudpayments-1"].publicId,
          amount: 1300,
          currency: "RUB",
          paymentSchema: "Single",
          externalId: session.id,
          description: `Корзина ${cartId}`,
          culture: "ru-RU",
          receiptEmail: "buyer@example.com",
          userInfo: { accountId: customerId, email: "buyer@example.com", phone: "+79001234567" },
          metadata: { cart_id: cartId },
        })
        expect(session.data).toMatchObject({ account_id: customerId, session_id: session.id, amount: 1300 })
        expect(body).not.toContain(KEYS["cloudpayments-1"].apiSecret)
        // the payment starts in the browser: the backend sends nothing
        expect(cloudpayments.calls).toHaveLength(0)
      })

      it("passes no accountId for a guest", async () => {
        await seedCloudPaymentsIntegration(getContainer())
        const { collectionId } = await createCloudPaymentsCart(getContainer())

        const { session } = await createSession(collectionId)

        expect(session.data.account_id).toBeNull()
        expect(session.data.widget.userInfo).not.toHaveProperty("accountId")
      })

      it("overwrites the amount and the transaction id a storefront forges", async () => {
        await seedCloudPaymentsIntegration(getContainer())
        const { collectionId } = await createCloudPaymentsCart(getContainer())

        const { session } = await createSession(collectionId, {
          amount: 1,
          currency_code: "usd",
          transaction_id: 999,
          account_id: "cus_somebody",
          widget: { amount: 1 },
          unknown_key: "x",
        })

        expect(session.data).toMatchObject({
          amount: 1300,
          currency_code: "rub",
          transaction_id: null,
          account_id: null,
          widget: { amount: 1300, currency: "RUB" },
        })
        expect(session.data.unknown_key ?? null).toBeNull()
      })

      it.each([
        ["en-US", "en-US", "Cart"],
        ["kk", "kk-KZ", "Корзина"],
        ["de-DE", "ru-RU", "Корзина"],
      ])("takes culture %s from the storefront as %s", async (sent, culture, word) => {
        await seedCloudPaymentsIntegration(getContainer())
        const { cartId, collectionId } = await createCloudPaymentsCart(getContainer())

        const { session } = await createSession(collectionId, { culture: sent })

        expect(session.data.widget).toMatchObject({ culture, description: `${word} ${cartId}` })
      })

      it("runs the second provider on its own instance's keys", async () => {
        await seedCloudPaymentsIntegration(getContainer())
        await seedCloudPaymentsIntegration(getContainer(), { capture: false }, "cloudpayments-2")
        const { collectionId } = await createCloudPaymentsCart(getContainer())

        const { session } = await createSession(collectionId, {}, SECOND_PROVIDER_ID)

        expect(session.data.instance_id).toBe("cloudpayments-2")
        expect(session.data.widget).toMatchObject({
          publicTerminalId: KEYS["cloudpayments-2"].publicId,
          paymentSchema: "Dual",
        })
      })
    })
  },
})
