import { createHmac } from "crypto"

export type NotificationKind = "check" | "pay" | "fail" | "confirm" | "refund" | "cancel"

const hmac = (message: string, secret: string) => createHmac("sha256", secret).update(message).digest("base64")

/**
 * Deliver a notification the way CloudPayments does: a url-encoded POST with `Content-HMAC` over
 * the raw body and `X-Content-HMAC` over the url-decoded one, both on the site's API Secret.
 * An empty `secret` signs with an empty key.
 */
export async function postNotification(
  api: any,
  kind: NotificationKind,
  fields: Record<string, string>,
  secret: string
): Promise<{ status: number; data: { code: number } }> {
  const body = new URLSearchParams(fields).toString()
  const res = await api.post(`/hooks/cloudpayments/${kind}`, body, {
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "content-hmac": hmac(body, secret),
      "x-content-hmac": hmac(decodeURIComponent(body.replace(/\+/g, " ")), secret),
    },
    validateStatus: () => true,
  })
  return { status: res.status, data: res.data }
}
