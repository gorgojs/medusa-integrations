import type { CloudPaymentsOptions } from "../../../../types/options"
import type { CloudPaymentsCart } from "../../../../workflows/get-cloudpayments-cart"
import CloudPaymentsProviderService from "../../services/cloudpayments"

/** A Medusa session id: `payses_` and a 26-character ULID. */
export const SESSION_ID = "payses_01JCPTESTAAAAAAAAAAAAAAAA"
export const CART_ID = "cart_01JCPTESTBBBBBBBBBBBBBBBBB"
export const CUSTOMER_ID = "cus_01JCPTESTCCCCCCCCCCCCCCCCC"
export const TRANSACTION_ID = 1001
export const PUBLIC_ID = "pk_test_cloudpayments"
export const API_SECRET = "test_api_secret_value"

export const DEFAULT_OPTIONS: CloudPaymentsOptions = {
  publicId: PUBLIC_ID,
  apiSecret: API_SECRET,
  capture: true,
  useReceipt: false,
}

export const RECEIPT_OPTIONS: Partial<CloudPaymentsOptions> = {
  useReceipt: true,
  taxItemDefault: "none",
  taxShippingDefault: "22",
}

export function cart(overrides: Partial<CloudPaymentsCart> = {}): CloudPaymentsCart {
  return {
    id: CART_ID,
    email: "buyer@example.com",
    currency_code: "rub",
    customer_id: CUSTOMER_ID,
    customer: { id: CUSTOMER_ID, has_account: true },
    total: 1300,
    items: [{ id: "item_1", product_title: "Футболка", variant_title: "M", quantity: 1, total: 1000, tax_lines: [{ rate: 22 }] }],
    shipping_methods: [{ id: "sm_1", name: "Курьер", total: 300, tax_lines: [] }],
    shipping_address: { phone: "+7 999 123-45-67" },
    billing_address: null,
    ...overrides,
  }
}

export function makeLogger() {
  return { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() } as any
}

/** A CloudPayments client stand-in: every method a jest mock the test sets up. */
export function makeClient() {
  return {
    test: jest.fn(),
    getPayment: jest.fn(),
    findPayment: jest.fn(),
    confirm: jest.fn(),
    void: jest.fn(),
    refund: jest.fn(),
    createReceipt: jest.fn(),
    chargeToken: jest.fn(),
  }
}

export type FakeClient = ReturnType<typeof makeClient>

export function makeProvider(options: Partial<CloudPaymentsOptions> = {}, cartValue: CloudPaymentsCart | null = cart()) {
  const logger = makeLogger()
  const client = makeClient()
  const provider = new (CloudPaymentsProviderService as any)({ logger }, { id: "cloudpayments-1" })
  provider.resolveOptions = jest.fn(async () => ({ ...DEFAULT_OPTIONS, ...options }))
  provider.getClient = jest.fn(() => client)
  provider.getCart = jest.fn().mockResolvedValue(cartValue)
  provider.getSession = jest.fn().mockResolvedValue(null)
  provider.runPaymentParams = jest.fn(async ({ params }) => params)
  provider.runReceipt = jest.fn(async ({ receipt }) => receipt)
  return { provider, client, logger }
}

/** A transaction as `/payments/get` and `/payments/find` return it. */
export function transaction(overrides: Record<string, unknown> = {}) {
  return {
    TransactionId: TRANSACTION_ID,
    Amount: 1300,
    Currency: "RUB",
    InvoiceId: SESSION_ID,
    AccountId: CUSTOMER_ID,
    Status: "Completed",
    StatusCode: 3,
    ...overrides,
  }
}

/** The data a session has after `initiatePayment`. */
export function sessionData(overrides: Record<string, unknown> = {}) {
  return {
    session_id: SESSION_ID,
    instance_id: "cloudpayments-1",
    cart_id: CART_ID,
    account_id: CUSTOMER_ID,
    amount: 1300,
    currency_code: "rub",
    capture: true,
    culture: "ru-RU",
    widget: null,
    receipt: null,
    transaction_id: null,
    status: null,
    refunds: [],
    ...overrides,
  }
}
