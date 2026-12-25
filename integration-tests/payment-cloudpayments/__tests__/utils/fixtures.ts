import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createPaymentCollectionForCartWorkflow,
  createRegionsWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
} from "@medusajs/medusa/core-flows"
import jwt from "jsonwebtoken"
import nock from "nock"

export const PROVIDER_ID = "pp_cloudpayments_cloudpayments"
export const SECOND_PROVIDER_ID = "pp_cloudpayments_cloudpayments-2"
export const CLOUDPAYMENTS_API = "https://api.cloudpayments.ru"

/** An admin bearer token, the way the other payment suites sign one. */
export async function createAdminHeaders(container: any): Promise<Record<string, string>> {
  const auth = container.resolve(Modules.AUTH)
  const users = container.resolve(Modules.USER)
  const user = await users.createUsers({ email: "admin@test.com" })
  const authIdentity = await auth.createAuthIdentities({
    provider_identities: [
      { provider: "emailpass", entity_id: "admin@test.com", provider_metadata: { password: "supersecret" } },
    ],
    app_metadata: { user_id: user.id },
  })
  const token = jwt.sign(
    { actor_id: user.id, actor_type: "user", auth_identity_id: authIdentity.id },
    "supersecret",
    { expiresIn: "1d" }
  )
  return { authorization: `Bearer ${token}` }
}

export async function createStoreHeaders(api: any, adminHeaders: Record<string, string>) {
  const { data } = await api.post(
    "/admin/api-keys",
    { title: "test-store-key", type: "publishable" },
    { headers: adminHeaders }
  )
  return { "x-publishable-api-key": data.api_key.token }
}

/** A stock location that ships by the manual provider, for orders that are delivered from Admin. */
async function createShipping(container: any) {
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const fulfillment = container.resolve(Modules.FULFILLMENT)
  const { result: locations } = await createStockLocationsWorkflow(container).run({
    input: { locations: [{ name: "Warehouse" }] },
  })
  const locationId = locations[0].id
  await link.create({
    [Modules.STOCK_LOCATION]: { stock_location_id: locationId },
    [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" },
  })
  const { result: profiles } = await createShippingProfilesWorkflow(container).run({
    input: { data: [{ name: "Default", type: "default" }] },
  })
  const set = await fulfillment.createFulfillmentSets({
    name: "Delivery",
    type: "shipping",
    service_zones: [{ name: "Russia", geo_zones: [{ type: "country", country_code: "ru" }] }],
  })
  await link.create({
    [Modules.STOCK_LOCATION]: { stock_location_id: locationId },
    [Modules.FULFILLMENT]: { fulfillment_set_id: set.id },
  })
  const { result: options } = await createShippingOptionsWorkflow(container).run({
    input: [
      {
        name: "Курьер",
        price_type: "flat",
        provider_id: "manual_manual",
        service_zone_id: set.service_zones[0].id,
        shipping_profile_id: profiles[0].id,
        type: { label: "Courier", description: "Courier", code: "courier" },
        prices: [{ currency_code: "rub", amount: 300 }],
      },
    ],
  })
  return { locationId: locationId as string, shippingOptionId: options[0].id as string }
}

export type CartLine = { title?: string; unitPrice: number; quantity?: number; taxRate?: number }

export type CartOptions = {
  currency?: "rub" | "eur"
  lines?: CartLine[]
  /** A delivery line, with the location and option an Admin fulfillment needs. */
  shipping?: { amount: number; taxRate?: number }
  /** A signed-up customer; without it the buyer is a guest. */
  customer?: boolean
}

/**
 * A cart that can be completed with either CloudPayments provider: a region in the cart's currency,
 * custom items with tax-inclusive prices and the given tax rates, and a payment collection.
 */
export async function createCloudPaymentsCart(
  container: any,
  { currency = "rub", lines = [{ unitPrice: 1300 }], shipping, customer }: CartOptions = {}
) {
  const country = currency === "rub" ? "ru" : "de"
  const { result: regions } = await createRegionsWorkflow(container).run({
    input: {
      regions: [
        {
          name: currency.toUpperCase(),
          currency_code: currency,
          countries: [country],
          payment_providers: [PROVIDER_ID, SECOND_PROVIDER_ID],
        },
      ],
    },
  })
  const customerId = customer
    ? (await container.resolve(Modules.CUSTOMER).createCustomers({ email: "buyer@example.com", has_account: true })).id
    : undefined
  const delivery = shipping ? await createShipping(container) : undefined
  const address = {
    first_name: "Иван",
    last_name: "Петров",
    address_1: "Тверская, 1",
    city: "Москва",
    postal_code: "125009",
    country_code: country,
    phone: "+7 (900) 123-45-67",
  }
  const cartModule = container.resolve(Modules.CART)
  const cart = await cartModule.createCarts({
    currency_code: currency,
    region_id: regions[0].id,
    customer_id: customerId,
    email: "buyer@example.com",
    billing_address: address,
    shipping_address: address,
    items: lines.map((line, index) => ({
      title: line.title ?? `Товар ${index + 1}`,
      quantity: line.quantity ?? 1,
      unit_price: line.unitPrice,
      is_tax_inclusive: true,
      // Medusa 2.25 cannot complete a custom item that requires shipping: it has no product
      requires_shipping: false,
    })),
  })
  const items = await cartModule.listLineItems({ cart_id: cart.id })
  const taxLines = lines.flatMap((line, index) => {
    const item = items.find((i: any) => i.title === (line.title ?? `Товар ${index + 1}`))
    return line.taxRate === undefined ? [] : [{ item_id: item.id, code: "vat", rate: line.taxRate }]
  })
  if (taxLines.length) {
    await cartModule.addLineItemTaxLines(taxLines)
  }
  if (shipping) {
    const [method] = await cartModule.addShippingMethods([
      {
        cart_id: cart.id,
        name: "Курьер",
        amount: shipping.amount,
        is_tax_inclusive: true,
        shipping_option_id: delivery!.shippingOptionId,
      },
    ])
    if (shipping.taxRate !== undefined) {
      await cartModule.addShippingMethodTaxLines([{ shipping_method_id: method.id, code: "vat", rate: shipping.taxRate }])
    }
  }
  const { result: collection } = await createPaymentCollectionForCartWorkflow(container).run({
    input: { cart_id: cart.id },
  })
  return {
    cartId: cart.id as string,
    collectionId: collection.id as string,
    customerId: customerId as string | undefined,
    locationId: delivery?.locationId,
  }
}

/** Close the network to everything but the local test server: a request to CloudPayments needs its own nock. */
export function mockCloudPaymentsNetwork() {
  nock.disableNetConnect()
  nock.enableNetConnect(/(localhost|127\.0\.0\.1)/)
}

export function restoreCloudPaymentsNetwork() {
  nock.cleanAll()
  nock.enableNetConnect()
  nock.restore()
}

export type CloudPaymentsStatus = "Authorized" | "Completed" | "Cancelled" | "Declined"

export type FakeTransaction = {
  TransactionId: number
  Amount: number
  Currency: string
  InvoiceId: string
  Status: CloudPaymentsStatus
  Reason?: string
  ReasonCode?: number
}

export type CloudPaymentsCall = { path: string; headers: Record<string, string>; body: any }

const ok = (Model?: unknown) => ({ Success: true, Message: null, ...(Model ? { Model } : {}) })
const fail = (Message: string) => ({ Success: false, Message })

/**
 * CloudPayments as a small state machine. A payment appears when the test calls `pay` or `decline`,
 * as the buyer would in the widget: the backend never creates one. Every call is recorded in
 * `calls`; the answers take the shapes of developers.cloudpayments.ru.
 */
export function mockCloudPayments() {
  const transactions: FakeTransaction[] = []
  const calls: CloudPaymentsCall[] = []
  const failures = new Set<string>()
  let sequence = 1000

  const byId = (id: number) => transactions.find((t) => t.TransactionId === id)
  const view = (t: FakeTransaction) => ok({ ...t, TestMode: true })

  const handlers: Record<string, (body: any) => object> = {
    "/test": () => ({ Success: true, Message: "bd6353c3-0ed6-4a65-946f-083664bf8dbd" }),
    "/payments/get": (body) => {
      const found = byId(body.TransactionId)
      return found ? view(found) : fail("Not found")
    },
    "/payments/find": (body) => {
      const found = [...transactions].reverse().find((t) => t.InvoiceId === body.InvoiceId)
      return found ? view(found) : fail("Not found")
    },
    "/payments/confirm": (body) => {
      const found = byId(body.TransactionId)
      if (found?.Status !== "Authorized") {
        return fail("Transaction cannot be confirmed")
      }
      found.Status = "Completed"
      return ok()
    },
    "/payments/void": (body) => {
      const found = byId(body.TransactionId)
      if (found?.Status !== "Authorized") {
        return fail("Transaction cannot be voided")
      }
      found.Status = "Cancelled"
      return ok()
    },
    "/payments/refund": (body) =>
      byId(body.TransactionId)?.Status === "Completed"
        ? ok({ TransactionId: (sequence += 1) })
        : fail("Transaction cannot be refunded"),
    "/kkt/receipt": () => ({ Success: true, Message: "Queued", Model: { Id: "Vy7uhtYEaLl" } }),
  }

  const scope = nock(CLOUDPAYMENTS_API).persist()
  for (const [path, handler] of Object.entries(handlers)) {
    scope.post(path).reply(function (_uri, requestBody) {
      const body = typeof requestBody === "string" && requestBody ? JSON.parse(requestBody) : requestBody
      const headers = Object.fromEntries(
        Object.entries(this.req.headers).map(([key, value]) => [key.toLowerCase(), String(value)])
      )
      calls.push({ path, headers, body })
      if (failures.delete(path)) {
        return [200, fail("Operation is not allowed")]
      }
      return [200, handler(body)]
    })
  }

  const add = (sessionId: string, status: CloudPaymentsStatus, amount: number, currency: string) => {
    const transaction: FakeTransaction = {
      TransactionId: (sequence += 1),
      Amount: amount,
      Currency: currency,
      InvoiceId: sessionId,
      Status: status,
    }
    transactions.push(transaction)
    return transaction
  }

  return {
    calls,
    callsTo: (path: string) => calls.filter((c) => c.path === path),
    /** The buyer paid in the widget: `Completed` in one stage, `Authorized` in two. */
    pay: (
      sessionId: string,
      { status = "Completed", amount = 1300, currency = "RUB" }: { status?: CloudPaymentsStatus; amount?: number; currency?: string } = {}
    ) => add(sessionId, status, amount, currency),
    /** The buyer's card was declined in the widget. */
    decline: (sessionId: string, { amount = 1300, currency = "RUB" } = {}) =>
      Object.assign(add(sessionId, "Declined", amount, currency), { Reason: "InsufficientFunds", ReasonCode: 5051 }),
    /** The next call to `path` answers `Success: false`. */
    failNext: (path: string) => failures.add(path),
  }
}

export type MockCloudPayments = ReturnType<typeof mockCloudPayments>

/** The fields of a notification about a transaction of the fake. */
export function notificationFields(
  transaction: FakeTransaction,
  overrides: Record<string, string | undefined> = {}
): Record<string, string> {
  const fields: Record<string, string | undefined> = {
    TransactionId: String(transaction.TransactionId),
    Amount: transaction.Amount.toFixed(2),
    Currency: transaction.Currency,
    DateTime: "2026-12-24 10:00:00",
    CardFirstSix: "424242",
    CardLastFour: "4242",
    TestMode: "1",
    Status: transaction.Status,
    OperationType: "Payment",
    InvoiceId: transaction.InvoiceId,
    Name: "IVAN PETROV",
    Email: "buyer@example.com",
    Description: "Корзина cart_1 +1",
    ...overrides,
  }
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Record<string, string>
}
