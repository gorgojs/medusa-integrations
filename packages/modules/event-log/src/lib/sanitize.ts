/**
 * Masking and size limits applied before an event leaves the process. The journal is shown in
 * Admin and stored by Gorgo or the merchant, so the write path — not the UI or the server — guarantees
 * that no secret is stored.
 */

export const REDACTED = "[redacted]"
export const MAX_STRING_LENGTH = 2000
export const MAX_ATTRIBUTES_BYTES = 16 * 1024
const MAX_DEPTH = 10

// Keys are compared after lowercasing and dropping `_`, `-`, `.` and spaces, so `apiKey`,
// `api_key`, `X-Api-Key` and `API KEY` all normalize the same way.
function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[-_.\s]/g, "")
}

// A key that contains one of these is masked: `secretKey`, `refresh_token`, `x-api-key`,
// `Set-Cookie`, `terminalPassword`, `customer_email`.
const DENIED_FRAGMENTS = [
  "token",
  "secret",
  "password",
  "passwd",
  "passphrase",
  "apikey",
  "privatekey",
  "authorization",
  "signature",
  "cookie",
  "license",
  "credential",
  "email",
  "phone",
].map(normalizeKey)

// Too short or too common to match inside other words (`pan` is in `company`), so these are
// masked only as the whole key. Card data as payment providers name it: T-Kassa sends `Pan`,
// `CardId`, `ExpDate` and `RebillId` in its webhooks.
const DENIED_KEYS = new Set(
  ["pan", "card_id", "card_number", "cvv", "cvv2", "cvc", "exp_date", "rebill_id", "auth", "pwd"].map(
    normalizeKey
  )
)

export function isDeniedKey(key: string): boolean {
  const normalized = normalizeKey(key)
  return DENIED_KEYS.has(normalized) || DENIED_FRAGMENTS.some((fragment) => normalized.includes(fragment))
}

export function truncateString(value: string, max = MAX_STRING_LENGTH): string {
  return value.length > max ? `${value.slice(0, max)}…` : value
}

function sanitizeValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === "string") return truncateString(value)
  if (value === null || typeof value !== "object") {
    // JSON has no place for these; drop them rather than store something misleading.
    if (typeof value === "function" || typeof value === "symbol" || value === undefined) return undefined
    if (typeof value === "bigint") return value.toString()
    return value
  }
  if (value instanceof Date) return value.toISOString()
  if (value instanceof Error) return truncateString(value.message)
  if (depth >= MAX_DEPTH) return "[too deep]"
  if (seen.has(value)) return "[circular]"
  seen.add(value)

  if (Array.isArray(value)) {
    return value.map((v) => {
      const s = sanitizeValue(v, depth + 1, seen)
      return s === undefined ? null : s
    })
  }

  const out: Record<string, unknown> = {}
  for (const [key, v] of Object.entries(value)) {
    if (isDeniedKey(key)) {
      out[key] = REDACTED
      continue
    }
    const s = sanitizeValue(v, depth + 1, seen)
    if (s !== undefined) out[key] = s
  }
  return out
}

/**
 * Masks secret and personal keys at any depth, cuts long strings and, if the result is still over
 * 16 KB, replaces the whole object with a marker that says how big it was.
 */
export function sanitizeAttributes(attributes: unknown): Record<string, unknown> {
  if (attributes === null || typeof attributes !== "object" || Array.isArray(attributes)) return {}
  const clean = sanitizeValue(attributes, 0, new WeakSet()) as Record<string, unknown>
  const bytes = Buffer.byteLength(JSON.stringify(clean), "utf8")
  if (bytes > MAX_ATTRIBUTES_BYTES) {
    return { _truncated: true, _original_bytes: bytes }
  }
  return clean
}
