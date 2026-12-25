import { createHmac } from "crypto"

export const NOTIFIED_SESSION_ID = "payses_01JCPTESTAAAAAAAAAAAAAAAA"
export const NOTIFIED_CUSTOMER_ID = "cus_01JCPTESTCCCCCCCCCCCCCCCCC"

/** The fields of a Pay notification as the url-encoded body carries them (D, Pay). */
export function payFields(overrides: Record<string, string | undefined> = {}): Record<string, string> {
  const fields: Record<string, string | undefined> = {
    TransactionId: "1001",
    Amount: "1300.00",
    Currency: "RUB",
    PaymentAmount: "1300.00",
    PaymentCurrency: "RUB",
    DateTime: "2026-12-24 10:00:00",
    CardFirstSix: "424242",
    CardLastFour: "4242",
    CardType: "Visa",
    CardExpDate: "12/30",
    TestMode: "1",
    Status: "Completed",
    OperationType: "Payment",
    InvoiceId: NOTIFIED_SESSION_ID,
    AccountId: NOTIFIED_CUSTOMER_ID,
    Name: "IVAN IVANOV",
    Email: "buyer@example.com",
    Token: "tk_secret_card_token",
    Description: "Корзина cart_1 +1",
    ...overrides,
  }
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Record<string, string>
}

/** The url-encoded body CloudPayments sends: spaces as `+`, Cyrillic percent-encoded. */
export function encodeBody(fields: Record<string, string>): string {
  return new URLSearchParams(fields).toString()
}

export function hmac(message: string | Buffer, secret: string): string {
  return createHmac("sha256", secret).update(message).digest("base64")
}

/** A notification signed with `secret` the way CloudPayments signs it: both headers. */
export function signed(fields: Record<string, string>, secret: string) {
  const body = encodeBody(fields)
  const raw = Buffer.from(body, "utf8")
  const decoded = decodeURIComponent(body.replace(/\+/g, " "))
  return {
    fields,
    raw,
    headers: { "content-hmac": hmac(raw, secret), "x-content-hmac": hmac(decoded, secret) } as Record<string, string>,
  }
}
