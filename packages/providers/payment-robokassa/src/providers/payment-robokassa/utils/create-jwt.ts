import { createHmac } from "crypto"

const base64Url = (input: string | Buffer): string =>
  Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")

/**
 * A compact HS256 JWT, the body of Robokassa's Refund API: header and payload Base64Url-encoded
 * without padding, signed with the shop's Password #3.
 */
export function createJwt(payload: Record<string, unknown>, secret: string): string {
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }))
  const body = base64Url(JSON.stringify(payload))
  const signature = base64Url(createHmac("sha256", secret).update(`${header}.${body}`).digest())
  return `${header}.${body}.${signature}`
}
