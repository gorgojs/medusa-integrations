import { hmacBase64, toRawBuffer, urlDecodeBody, verifyNotification } from "../signature"

/**
 * A Pay body with `+` and Cyrillic in the description. The signatures were computed outside this
 * code, with Python's `hmac`, `hashlib` and `urllib.parse.unquote_plus`, on the secret `test_secret`.
 */
const RAW =
  "TransactionId=1001&Amount=100.00&Currency=RUB&InvoiceId=payses_01&Description=%D0%9A%D0%BE%D1%80%D0%B7%D0%B8%D0%BD%D0%B0+%2B1&Status=Completed"
const CONTENT_HMAC = "UNiPwbwvLQf7TNec+MiP4UG2xh45Dnq7ugp3c6g+kZ8="
const X_CONTENT_HMAC = "50fgrFK1N37aoWi1tmDYyyAlP4SOSAuPcqMM2gVUzUk="
const SECRET = "test_secret"

describe("signature", () => {
  it("matches the reference HMACs", () => {
    expect(hmacBase64(RAW, SECRET)).toBe(CONTENT_HMAC)
    expect(hmacBase64(urlDecodeBody(RAW)!, SECRET)).toBe(X_CONTENT_HMAC)
    expect(urlDecodeBody(RAW)).toContain("Description=Корзина +1")
  })

  it("passes Content-HMAC over the raw body", () => {
    expect(verifyNotification({ rawBody: Buffer.from(RAW), headers: { "content-hmac": CONTENT_HMAC } }, SECRET)).toEqual({
      valid: true,
      matched: "Content-HMAC",
    })
  })

  it("passes X-Content-HMAC over the decoded body", () => {
    expect(verifyNotification({ rawBody: RAW, headers: { "X-Content-HMAC": X_CONTENT_HMAC } }, SECRET)).toEqual({
      valid: true,
      matched: "X-Content-HMAC",
    })
  })

  it("passes when either header matches and the other one is wrong", () => {
    expect(
      verifyNotification(
        { rawBody: Buffer.from(RAW), headers: { "content-hmac": "AAAA", "x-content-hmac": [X_CONTENT_HMAC] } },
        SECRET
      ).valid
    ).toBe(true)
  })

  it("rejects a changed byte, a wrong length, an empty secret and an empty body without throwing (К3)", () => {
    const changed = RAW.replace("100.00", "100.01")
    expect(verifyNotification({ rawBody: changed, headers: { "content-hmac": CONTENT_HMAC, "x-content-hmac": X_CONTENT_HMAC } }, SECRET).valid).toBe(false)
    expect(verifyNotification({ rawBody: RAW, headers: { "content-hmac": CONTENT_HMAC.slice(0, 10) } }, SECRET).valid).toBe(false)
    expect(verifyNotification({ rawBody: RAW, headers: { "content-hmac": hmacBase64(RAW, "") } }, "").valid).toBe(false)
    expect(verifyNotification({ rawBody: RAW, headers: { "content-hmac": CONTENT_HMAC } }, undefined).valid).toBe(false)
    expect(verifyNotification({ rawBody: "", headers: { "content-hmac": hmacBase64("", SECRET) } }, SECRET).valid).toBe(false)
    expect(verifyNotification({ rawBody: undefined, headers: { "content-hmac": CONTENT_HMAC } }, SECRET).valid).toBe(false)
    expect(verifyNotification({ rawBody: RAW, headers: {} }, SECRET).valid).toBe(false)
    expect(verifyNotification({ rawBody: "%E0%A4%A", headers: { "x-content-hmac": "x" } }, SECRET).valid).toBe(false)
  })

  it("reads a raw body that went through the event bus", () => {
    const buffer = Buffer.from(RAW)
    expect(toRawBuffer(JSON.parse(JSON.stringify(buffer)))?.toString()).toBe(RAW)
    expect(toRawBuffer(RAW)?.toString()).toBe(RAW)
    expect(toRawBuffer(buffer)).toBe(buffer)
    expect(toRawBuffer(new Uint8Array(buffer))?.toString()).toBe(RAW)
    expect(toRawBuffer(undefined)).toBeUndefined()
    expect(toRawBuffer({ some: "thing" })).toBeUndefined()
  })
})
