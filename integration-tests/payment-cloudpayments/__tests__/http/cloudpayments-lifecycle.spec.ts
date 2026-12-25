/**
 * The whole CloudPayments payment cycle through the store, admin and notification APIs: a session
 * created at the pay button → the buyer pays in the widget (the test moves the fake) → Check, Pay
 * or cart completion → capture, void and refunds from Admin → the settlement receipt on delivery.
 *
 * The provider and the routes run from the built package; nock plays CloudPayments and records
 * what it was sent.
 */
import { medusaIntegrationTestRunner, TestEventUtils } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import nock from "nock"
import {
  CartOptions,
  createAdminHeaders,
  createCloudPaymentsCart,
  createStoreHeaders,
  mockCloudPayments,
  mockCloudPaymentsNetwork,
  notificationFields,
  PROVIDER_ID,
  restoreCloudPaymentsNetwork,
  SECOND_PROVIDER_ID,
} from "../utils/fixtures"
import { NotificationKind, postNotification } from "../utils/notify"
import { InstanceId, KEYS, RECEIPT_SETTINGS, seedCloudPaymentsIntegration } from "../utils/seed-cloudpayments"

jest.setTimeout(180 * 1000)

beforeAll(() => mockCloudPaymentsNetwork())
afterAll(() => restoreCloudPaymentsNetwork())

const SECRET = KEYS["cloudpayments-1"].apiSecret

medusaIntegrationTestRunner({
  inApp: true,
  env: {},
  testSuite: ({ api, getContainer }) => {
    let adminHeaders: Record<string, string>
    let storeHeaders: Record<string, string>

    beforeEach(async () => {
      adminHeaders = await createAdminHeaders(getContainer())
      storeHeaders = await createStoreHeaders(api, adminHeaders)
    })
    afterEach(() => {
      nock.abortPendingRequests()
      nock.cleanAll()
    })

    const createSession = async (collectionId: string, providerId: string) => {
      const res = await api.post(
        `/store/payment-collections/${collectionId}/payment-sessions`,
        { provider_id: providerId, data: {} },
        { headers: storeHeaders, validateStatus: () => true }
      )
      if (res.status !== 200) {
        throw new Error(`payment session: ${res.status} ${JSON.stringify(res.data)}`)
      }
      return res.data.payment_collection.payment_sessions[0]
    }

    const completeCart = (cartId: string) =>
      api.post(`/store/carts/${cartId}/complete`, {}, { headers: storeHeaders, validateStatus: () => true })

    const listPayments = async (collectionId: string) => {
      const paymentModule: any = getContainer().resolve(Modules.PAYMENT)
      return paymentModule.listPayments({ payment_collection_id: collectionId }, { relations: ["captures", "refunds"] })
    }

    const listOrders = async () => {
      const orderModule: any = getContainer().resolve(Modules.ORDER)
      return orderModule.listOrders({})
    }

    const sessionStatus = async (id: string) => {
      const paymentModule: any = getContainer().resolve(Modules.PAYMENT)
      return (await paymentModule.retrievePaymentSession(id)).status
    }

    const notify = (kind: NotificationKind, fields: Record<string, string>, secret: string = SECRET) =>
      postNotification(api, kind, fields, secret)

    /** A cart with a CloudPayments session the buyer has not paid yet. */
    const openPayment = async ({
      settings = {},
      cart = {},
      instanceId = "cloudpayments-1" as InstanceId,
    }: { settings?: Record<string, unknown>; cart?: CartOptions; instanceId?: InstanceId } = {}) => {
      await seedCloudPaymentsIntegration(getContainer(), settings, instanceId)
      const cloudpayments = mockCloudPayments()
      const created = await createCloudPaymentsCart(getContainer(), cart)
      const session = await createSession(
        created.collectionId,
        instanceId === "cloudpayments-1" ? PROVIDER_ID : SECOND_PROVIDER_ID
      )
      return { cloudpayments, session, ...created }
    }

    /** A cart the buyer paid in the widget, turned into an order by the Pay notification. */
    const paidByNotification = async (args: Parameters<typeof openPayment>[0] = {}) => {
      const opened = await openPayment(args)
      const capture = (args.settings?.capture ?? true) as boolean
      const transaction = opened.cloudpayments.pay(opened.session.id, {
        status: capture ? "Completed" : "Authorized",
        amount: opened.session.data.amount,
      })
      const answer = await notify("pay", notificationFields(transaction))
      expect(answer).toEqual({ status: 200, data: { code: 0 } })
      const [payment] = await listPayments(opened.collectionId)
      const [order] = await listOrders()
      return { ...opened, transaction, payment, order }
    }

    const expectNothingCreated = async (collectionId: string) => {
      expect(await listOrders()).toHaveLength(0)
      expect(await listPayments(collectionId)).toHaveLength(0)
    }

    describe("Check", () => {
      const checkFields = (session: any, overrides: Record<string, string | undefined> = {}) =>
        notificationFields(
          { TransactionId: 500, Amount: 1300, Currency: "RUB", InvoiceId: session.id, Status: "Completed" },
          overrides
        )

      it("accepts the session and refuses a changed amount, a foreign InvoiceId and a foreign AccountId", async () => {
        const { session, customerId, collectionId, cloudpayments } = await openPayment({ cart: { customer: true } })

        const right = await notify("check", checkFields(session, { AccountId: customerId }))
        const amount = await notify("check", checkFields(session, { Amount: "1.00" }))
        const invoice = await notify("check", checkFields(session, { InvoiceId: "payses_somebody_else" }))
        const account = await notify("check", checkFields(session, { AccountId: "cus_somebody_else" }))

        expect([right, amount, invoice, account].map((r) => r.data.code)).toEqual([0, 12, 10, 11])
        expect(cloudpayments.calls).toHaveLength(0)
        await expectNothingCreated(collectionId)
      })

      it("refuses a session that is already paid", async () => {
        const { session } = await paidByNotification()

        const answer = await notify("check", checkFields(session))

        expect(answer.data.code).toBe(13)
      })
    })

    describe("Pay and cart completion", () => {
      it("creates an order with a captured payment from a one-stage Pay, and only one on a repeat", async () => {
        const { cloudpayments, session, collectionId, transaction, payment } = await paidByNotification()

        expect(await listOrders()).toHaveLength(1)
        expect(payment.captures).toHaveLength(1)
        expect(payment.data).toMatchObject({
          session_id: session.id,
          transaction_id: transaction.TransactionId,
          status: "Completed",
        })

        const repeat = await notify("pay", notificationFields(transaction))

        expect(repeat).toEqual({ status: 200, data: { code: 0 } })
        expect(await listOrders()).toHaveLength(1)
        const payments = await listPayments(collectionId)
        expect(payments).toHaveLength(1)
        expect(payments[0].captures).toHaveLength(1)
        expect(cloudpayments.callsTo("/payments/confirm")).toHaveLength(0)
      })

      it("finds the payment through /payments/find when the cart is completed without a Pay", async () => {
        const { cloudpayments, session, cartId, collectionId } = await openPayment()
        cloudpayments.pay(session.id)

        const res = await completeCart(cartId)

        expect(res.status).toBe(200)
        expect(res.data.type).toBe("order")
        expect(cloudpayments.callsTo("/payments/find")[0].body).toEqual({ InvoiceId: session.id })
        const [payment] = await listPayments(collectionId)
        expect(payment.captured_at).toBeTruthy()
      })

      it("answers 401 to a Pay signed with a wrong key or an empty one, and creates no order", async () => {
        const { cloudpayments, session, collectionId } = await openPayment()
        const transaction = cloudpayments.pay(session.id)

        const wrong = await notify("pay", notificationFields(transaction), "not-the-secret")
        const empty = await notify("pay", notificationFields(transaction), "")

        expect(wrong).toEqual({ status: 401, data: { code: 13 } })
        expect(empty).toEqual({ status: 401, data: { code: 13 } })
        await expectNothingCreated(collectionId)
      })

      it("answers 0 to a Pay for less than the session, and creates no order", async () => {
        const { cloudpayments, session, collectionId } = await openPayment()
        const transaction = cloudpayments.pay(session.id, { amount: 1 })

        const answer = await notify("pay", notificationFields(transaction))

        expect(answer).toEqual({ status: 200, data: { code: 0 } })
        await expectNothingCreated(collectionId)
      })

      it("processes a Pay signed with the second site's secret for the second provider's session", async () => {
        await seedCloudPaymentsIntegration(getContainer())
        const { cloudpayments, session, collectionId } = await openPayment({ instanceId: "cloudpayments-2" })
        const transaction = cloudpayments.pay(session.id)

        const answer = await notify("pay", notificationFields(transaction), KEYS["cloudpayments-2"].apiSecret)

        expect(answer).toEqual({ status: 200, data: { code: 0 } })
        expect(await listOrders()).toHaveLength(1)
        const [payment] = await listPayments(collectionId)
        expect(payment.provider_id).toBe(SECOND_PROVIDER_ID)
      })
    })

    describe("two-stage payment", () => {
      const settings = { capture: false, ...RECEIPT_SETTINGS }

      it("confirms the whole hold with the receipt on capture from Admin, and a Confirm after it captures nothing", async () => {
        const { cloudpayments, payment, transaction, collectionId } = await paidByNotification({ settings })
        expect(payment.captures).toHaveLength(0)

        const res = await api.post(`/admin/payments/${payment.id}/capture`, {}, { headers: adminHeaders })

        expect(res.status).toBe(200)
        const confirms = cloudpayments.callsTo("/payments/confirm")
        expect(confirms).toHaveLength(1)
        expect(confirms[0].body).toMatchObject({ TransactionId: transaction.TransactionId, Amount: 1300 })
        expect(confirms[0].body.JsonData.cloudPayments.customerReceipt).toMatchObject({
          amounts: { electronic: 1300 },
          items: [expect.objectContaining({ amount: 1300 })],
        })
        expect(confirms[0].headers["x-request-id"]).toBeTruthy()

        const confirm = await notify("confirm", notificationFields(transaction, { Status: "Completed", OperationType: undefined }))

        expect(confirm).toEqual({ status: 200, data: { code: 0 } })
        expect(cloudpayments.callsTo("/payments/confirm")).toHaveLength(1)
        const [captured] = await listPayments(collectionId)
        expect(captured.captures).toHaveLength(1)
      })

      it("captures in Medusa without calling confirm when the hold is confirmed in the dashboard", async () => {
        const { cloudpayments, transaction, collectionId } = await paidByNotification({ settings: { capture: false } })
        transaction.Status = "Completed"

        const answer = await notify("confirm", notificationFields(transaction, { OperationType: undefined }))

        expect(answer).toEqual({ status: 200, data: { code: 0 } })
        const [payment] = await listPayments(collectionId)
        expect(payment.captures).toHaveLength(1)
        expect(payment.captured_at).toBeTruthy()
        expect(cloudpayments.callsTo("/payments/confirm")).toHaveLength(0)
      })

      it("voids the hold when the order is canceled from Admin", async () => {
        const { cloudpayments, order, transaction } = await paidByNotification({ settings: { capture: false } })

        const res = await api.post(`/admin/orders/${order.id}/cancel`, {}, { headers: adminHeaders })

        expect(res.status).toBe(200)
        const voids = cloudpayments.callsTo("/payments/void")
        expect(voids).toHaveLength(1)
        expect(voids[0].body).toEqual({ TransactionId: transaction.TransactionId })
        expect(voids[0].headers["x-request-id"]).toBeTruthy()
        expect(transaction.Status).toBe("Cancelled")
      })
    })

    describe("refunds", () => {
      const refund = (paymentId: string, amount: number) =>
        api.post(`/admin/payments/${paymentId}/refund`, { amount }, { headers: adminHeaders, validateStatus: () => true })

      it("sends two partial refunds with their own X-Request-ID and amounts", async () => {
        const { cloudpayments, payment, transaction, collectionId } = await paidByNotification()

        expect((await refund(payment.id, 500)).status).toBe(200)
        expect((await refund(payment.id, 200.5)).status).toBe(200)

        const refunds = cloudpayments.callsTo("/payments/refund")
        expect(refunds.map((r) => r.body)).toEqual([
          { TransactionId: transaction.TransactionId, Amount: 500 },
          { TransactionId: transaction.TransactionId, Amount: 200.5 },
        ])
        expect(refunds[0].headers["x-request-id"]).toBeTruthy()
        expect(refunds[1].headers["x-request-id"]).toBeTruthy()
        expect(refunds[0].headers["x-request-id"]).not.toBe(refunds[1].headers["x-request-id"])
        const [refunded] = await listPayments(collectionId)
        expect(refunded.refunds).toHaveLength(2)
        expect(refunded.data.refunds.map((r: any) => r.amount)).toEqual([500, 200.5])
      })

      it("records no refund in Medusa when CloudPayments refuses it", async () => {
        const { cloudpayments, payment, collectionId } = await paidByNotification()
        cloudpayments.failNext("/payments/refund")

        const res = await refund(payment.id, 500)

        expect(res.status).toBeGreaterThanOrEqual(400)
        expect(cloudpayments.callsTo("/payments/refund")).toHaveLength(1)
        const [unchanged] = await listPayments(collectionId)
        expect(unchanged.refunds).toHaveLength(0)
      })
    })

    describe("receipts", () => {
      it("maps a 22% rate to 22, and a 20% rate or none to the default", async () => {
        const { session } = await openPayment({
          settings: RECEIPT_SETTINGS,
          cart: {
            lines: [
              { title: "22%", unitPrice: 1220, taxRate: 22 },
              { title: "20%", unitPrice: 1200, taxRate: 20 },
              { title: "без ставки", unitPrice: 100 },
            ],
          },
        })

        const { receipt } = session.data.widget
        expect(Object.fromEntries(receipt.items.map((i: any) => [i.label, i.vat]))).toEqual({
          "22%": 22,
          "20%": 10,
          "без ставки": 10,
        })
        expect(receipt.amounts).toEqual({ electronic: 2520 })
        expect(receipt.taxationSystem).toBe(0)
      })

      it("takes the currency of a EUR region", async () => {
        const { session } = await openPayment({ cart: { currency: "eur" } })

        expect(session.data.widget.currency).toBe("EUR")
      })

      it("sends a prepayment receipt first and one settlement receipt when the order is delivered", async () => {
        const { cloudpayments, session, payment, order, locationId } = await paidByNotification({
          settings: { ...RECEIPT_SETTINGS, receiptMode: "prepayment", inn: "7708806062" },
          cart: { lines: [{ unitPrice: 1220, taxRate: 22 }], shipping: { amount: 300 } },
        })
        const first = session.data.widget.receipt.items
        expect(first.map((i: any) => [i.method, i.vat])).toEqual([
          [1, 122],
          [1, 105],
        ])
        expect(cloudpayments.callsTo("/kkt/receipt")).toHaveLength(0)

        const orderModule: any = getContainer().resolve(Modules.ORDER)
        const detail = await orderModule.retrieveOrder(order.id, { relations: ["items"] })
        const fulfilled = await api.post(
          `/admin/orders/${order.id}/fulfillments?fields=*fulfillments`,
          { items: detail.items.map((i: any) => ({ id: i.id, quantity: 1 })), location_id: locationId },
          { headers: adminHeaders }
        )
        const fulfillmentId = fulfilled.data.order.fulfillments[0].id
        const eventBus: any = getContainer().resolve(Modules.EVENT_BUS)
        let processed = TestEventUtils.waitSubscribersExecution("delivery.created", eventBus, { timeout: 60_000 })
        await api.post(
          `/admin/orders/${order.id}/fulfillments/${fulfillmentId}/mark-as-delivered`,
          {},
          { headers: adminHeaders }
        )
        await processed

        const receipts = cloudpayments.callsTo("/kkt/receipt")
        expect(receipts).toHaveLength(1)
        expect(receipts[0].body).toMatchObject({ Inn: "7708806062", Type: "Income", InvoiceId: session.id })
        const { items, amounts } = receipts[0].body.CustomerReceipt
        expect(items.map((i: any) => [i.method, i.vat])).toEqual([
          [4, 22],
          [4, 5],
        ])
        expect(amounts).toEqual({ electronic: 0, advancePayment: 1520 })
        expect(receipts[0].headers["x-request-id"]).toBe(`post-sale-${payment.id}`)

        // the same event again sends nothing
        processed = TestEventUtils.waitSubscribersExecution("delivery.created", eventBus, { timeout: 60_000 })
        await eventBus.emit({ name: "delivery.created", data: { id: fulfillmentId } })
        await processed
        expect(cloudpayments.callsTo("/kkt/receipt")).toHaveLength(1)
      })
    })

    describe("Fail, Refund and Cancel", () => {
      it("answers 0 and changes nothing", async () => {
        const { cloudpayments, session, collectionId } = await openPayment()
        const declined = cloudpayments.decline(session.id)

        const fail = await notify("fail", notificationFields(declined, { Reason: "InsufficientFunds", ReasonCode: "5051" }))

        expect(fail).toEqual({ status: 200, data: { code: 0 } })
        expect(await sessionStatus(session.id)).toBe("pending")
        await expectNothingCreated(collectionId)

        const transaction = cloudpayments.pay(session.id)
        await notify("pay", notificationFields(transaction))
        const [before] = await listPayments(collectionId)

        const refunded = await notify(
          "refund",
          notificationFields(transaction, { OperationType: "Refund", PaymentTransactionId: String(transaction.TransactionId) })
        )
        const canceled = await notify("cancel", notificationFields(transaction, { Status: undefined, OperationType: undefined }))

        expect(refunded).toEqual({ status: 200, data: { code: 0 } })
        expect(canceled).toEqual({ status: 200, data: { code: 0 } })
        const [after] = await listPayments(collectionId)
        expect(after.refunds).toHaveLength(0)
        expect(after.canceled_at).toBeNull()
        expect(after.captures).toHaveLength(before.captures.length)
        expect(after.data).toEqual(before.data)
        expect(await listOrders()).toHaveLength(1)
      })
    })
  },
})
