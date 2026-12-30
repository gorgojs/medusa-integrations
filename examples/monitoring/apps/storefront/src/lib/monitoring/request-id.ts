/**
 * Links a storefront error to the backend request that caused it. The Medusa client sends a fresh
 * `x-request-id`, and when the request fails, the id stays on the error. The error is often wrapped
 * before Sentry sees it, so the id is looked up along the `cause` chain.
 *
 * The id is on the error and not on a Sentry scope, which one server request could share with
 * another. It is under a global symbol because Next.js bundles `instrumentation.ts` apart from the
 * pages: a WeakMap in this module would exist twice, and each bundle would see only its own.
 */
const REQUEST_ID = Symbol.for("gorgo.request_id")

export function rememberRequestId(error: unknown, requestId: string) {
  if (typeof error === "object" && error !== null && Object.isExtensible(error)) {
    // Not enumerable, so it does not show up when the error is printed
    Object.defineProperty(error, REQUEST_ID, { value: requestId, configurable: true })
  }
}

export function findRequestId(error: unknown): string | undefined {
  let current = error
  for (let depth = 0; depth < 5; depth++) {
    if (typeof current !== "object" || current === null) return undefined
    const id = (current as { [REQUEST_ID]?: unknown })[REQUEST_ID]
    if (typeof id === "string") return id
    current = (current as { cause?: unknown }).cause
  }
  return undefined
}
