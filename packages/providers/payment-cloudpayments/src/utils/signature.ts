import { createHmac, timingSafeEqual } from "node:crypto"

/** HMAC-SHA256 of a message on the API Secret, in base64 (D, "Проверка уведомлений"). */
export function hmacBase64(message: string | Buffer, secret: string): string {
  return createHmac("sha256", Buffer.from(secret, "utf8")).update(message).digest("base64")
}

/**
 * The url-decoded form of a url-encoded body, which `X-Content-HMAC` is computed over: `+` is a
 * space, then every `%XX` sequence is decoded. A malformed sequence gives `undefined`.
 */
export function urlDecodeBody(raw: string): string | undefined {
  try {
    return decodeURIComponent(raw.replace(/\+/g, " "))
  } catch {
    return undefined
  }
}

function sameSignature(received: string | undefined, expected: string): boolean {
  if (!received) {
    return false
  }
  const a = Buffer.from(received.trim(), "utf8")
  const b = Buffer.from(expected, "utf8")
  return a.length === b.length && timingSafeEqual(a, b)
}

export type NotificationRequest = {
  /** The body exactly as it arrived, from `preserveRawBody`. */
  rawBody: Buffer | string | undefined | null
  headers: Record<string, string | string[] | undefined>
}

function header(headers: NotificationRequest["headers"], name: string): string | undefined {
  const wanted = name.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) {
      return Array.isArray(value) ? value[0] : value
    }
  }
  return undefined
}

export type SignatureCheck = {
  valid: boolean
  /** Which header matched, for the debug log. */
  matched?: "Content-HMAC" | "X-Content-HMAC"
}

/**
 * Checks a notification against one API Secret. `Content-HMAC` is the HMAC of the raw body,
 * `X-Content-HMAC` the HMAC of the url-decoded body (D, "Проверка уведомлений"); either one passes.
 * No raw body, no header or an empty secret never passes: both vendor modules accepted an HMAC
 * computed with an empty key (К3).
 */
export function verifyNotification(request: NotificationRequest, secret: string | undefined | null): SignatureCheck {
  if (!secret) {
    return { valid: false }
  }
  const raw = request.rawBody
  if (raw === undefined || raw === null || raw.length === 0) {
    return { valid: false }
  }
  const rawBuffer = Buffer.isBuffer(raw) ? raw : Buffer.from(raw, "utf8")

  const contentHmac = header(request.headers, "Content-HMAC")
  if (sameSignature(contentHmac, hmacBase64(rawBuffer, secret))) {
    return { valid: true, matched: "Content-HMAC" }
  }

  const xContentHmac = header(request.headers, "X-Content-HMAC")
  if (xContentHmac) {
    const decoded = urlDecodeBody(rawBuffer.toString("utf8"))
    if (decoded !== undefined && sameSignature(xContentHmac, hmacBase64(decoded, secret))) {
      return { valid: true, matched: "X-Content-HMAC" }
    }
  }
  return { valid: false }
}

/** Reads a raw body that went through the event bus, where a Buffer becomes `{ type, data }`. */
export function toRawBuffer(raw: unknown): Buffer | undefined {
  if (raw === undefined || raw === null) {
    return undefined
  }
  if (Buffer.isBuffer(raw)) {
    return raw
  }
  if (typeof raw === "string") {
    return Buffer.from(raw, "utf8")
  }
  if (typeof raw === "object" && (raw as { type?: string }).type === "Buffer" && Array.isArray((raw as { data?: unknown }).data)) {
    return Buffer.from((raw as { data: number[] }).data)
  }
  if (raw instanceof Uint8Array) {
    return Buffer.from(raw)
  }
  return undefined
}
