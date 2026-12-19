import { describe, expect, it } from "@jest/globals"
import { isDeniedKey, MAX_ATTRIBUTES_BYTES, MAX_STRING_LENGTH, REDACTED, sanitizeAttributes } from "../sanitize"

describe("sanitizeAttributes", () => {
  it("masks denylisted keys at any depth, ignoring case and separators", () => {
    const out = sanitizeAttributes({
      count: 3,
      Authorization: "Basic abc",
      request: {
        headers: { "X-Api-Key": "k", apiKey: "k2" },
        items: [{ password: "p", sku: "A-1" }, { nested: { client_secret: "s", access_token: "t" } }],
      },
      license: "gorgo_xxx",
      Signature: "sig",
      token: "t",
      secret: "s",
    })
    expect(out).toEqual({
      count: 3,
      Authorization: REDACTED,
      request: {
        headers: { "X-Api-Key": REDACTED, apiKey: REDACTED },
        items: [{ password: REDACTED, sku: "A-1" }, { nested: { client_secret: REDACTED, access_token: REDACTED } }],
      },
      license: REDACTED,
      Signature: REDACTED,
      token: REDACTED,
      secret: REDACTED,
    })
  })

  it.each([
    "secretKey",
    "secret_key",
    "webhookSecret",
    "refresh_token",
    "idToken",
    "x-api-key",
    "X-API-KEY",
    "privateKey",
    "Proxy-Authorization",
    "cookie",
    "Set-Cookie",
    "Password",
    "terminalPassword",
    "pwd",
    "credentials",
    "Pan",
    "CardId",
    "card_number",
    "ExpDate",
    "RebillId",
    "cvv",
  ])("masks %s", (key) => {
    expect(isDeniedKey(key)).toBe(true)
  })

  it.each([
    "company",
    "span",
    "expand",
    "sku",
    "status",
    "amount",
    "id",
    "order_id",
    "payment_id",
    "key",
    "name",
    "email",
    "customer_email",
    "phone",
    "billing.phone",
  ])(
    "keeps %s",
    (key) => {
      expect(isDeniedKey(key)).toBe(false)
    }
  )

  it("masks the secrets and card data of a T-Kassa request and webhook, and keeps the buyer's contacts", () => {
    const out = sanitizeAttributes({
      request: {
        TerminalKey: "DemoTerminal",
        Password: "demo-terminal-password",
        Amount: 1000,
        Receipt: { Email: "buyer@example.com", Phone: "+79990000000", Taxation: "osn" },
      },
      webhook: { Status: "CONFIRMED", Pan: "430000******0777", CardId: 123, RebillId: 456, Token: "abc" },
    })
    expect(out).toEqual({
      request: {
        TerminalKey: "DemoTerminal",
        Password: REDACTED,
        Amount: 1000,
        Receipt: { Email: "buyer@example.com", Phone: "+79990000000", Taxation: "osn" },
      },
      webhook: { Status: "CONFIRMED", Pan: REDACTED, CardId: REDACTED, RebillId: REDACTED, Token: REDACTED },
    })
  })

  it("masks a denylisted key even when its value is an object", () => {
    expect(sanitizeAttributes({ secret: { a: 1 } })).toEqual({ secret: REDACTED })
  })

  it("cuts strings longer than 2000 characters", () => {
    const out = sanitizeAttributes({ error: "x".repeat(5000), deep: { list: ["y".repeat(2001)] } }) as any
    expect(out.error).toHaveLength(MAX_STRING_LENGTH + 1)
    expect(out.error.endsWith("…")).toBe(true)
    expect(out.deep.list[0]).toHaveLength(MAX_STRING_LENGTH + 1)
  })

  it("replaces attributes over 16 KB with a marker", () => {
    const big = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${i}`, "z".repeat(1500)]))
    const out = sanitizeAttributes(big)
    expect(out._truncated).toBe(true)
    expect(out._original_bytes).toBeGreaterThan(MAX_ATTRIBUTES_BYTES)
    expect(Object.keys(out)).toEqual(["_truncated", "_original_bytes"])
  })

  it("keeps JSON-safe values and serializes dates, errors and cycles", () => {
    const cyclic: any = { a: 1 }
    cyclic.self = cyclic
    const out = sanitizeAttributes({
      when: new Date("2026-10-30T10:00:00.000Z"),
      err: new Error("boom"),
      fn: () => 1,
      undef: undefined,
      cyclic,
    })
    expect(out).toEqual({
      when: "2026-10-30T10:00:00.000Z",
      err: "boom",
      cyclic: { a: 1, self: "[circular]" },
    })
  })

  it("returns an empty object for non-object input", () => {
    expect(sanitizeAttributes(null)).toEqual({})
    expect(sanitizeAttributes("str")).toEqual({})
    expect(sanitizeAttributes([1, 2])).toEqual({})
  })
})
