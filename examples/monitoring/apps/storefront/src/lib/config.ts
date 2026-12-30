import { rememberRequestId } from "@lib/monitoring/request-id"
import { getLocaleHeader } from "@lib/util/get-locale-header"
import Medusa, { type FetchArgs, type FetchInput } from "@medusajs/js-sdk"

// Defaults to standard port for Medusa server
let MEDUSA_BACKEND_URL = "http://localhost:9000"

if (process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL) {
  MEDUSA_BACKEND_URL = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL
}

export const sdk = new Medusa({
  baseUrl: MEDUSA_BACKEND_URL,
  debug: process.env.NODE_ENV === "development",
  publishableKey: process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY,
})

const originalFetch = sdk.client.fetch.bind(sdk.client)

/**
 * Fetch without the ambient `x-medusa-locale` header, so the Store API answers
 * with the base records instead of a translation. Use it from routes that are
 * not locale-scoped (llms.txt, sitemap): there `getLocale()` would fall back to
 * the visitor's cookie, and whichever language happened to fill the cache would
 * be served to everyone.
 */
export const fetchWithoutLocale = originalFetch

sdk.client.fetch = async <T>(
  input: FetchInput,
  init?: FetchArgs
): Promise<T> => {
  const headers = init?.headers ?? {}
  let localeHeader: Record<string, string | null> | undefined
  try {
    localeHeader = await getLocaleHeader()
    headers["x-medusa-locale"] ??= localeHeader["x-medusa-locale"]
  } catch {}

  const newHeaders = {
    ...localeHeader,
    ...headers,
  }
  init = {
    ...init,
    headers: newHeaders,
  }

  // Next.js keys its cache by the headers too, so a fresh id would make every
  // cached request a miss.
  if (init.cache === "force-cache") {
    return originalFetch(input, init)
  }

  const requestId = crypto.randomUUID()
  init.headers = { ...newHeaders, "x-request-id": requestId }
  try {
    return await originalFetch<T>(input, init)
  } catch (error) {
    rememberRequestId(error, requestId)
    throw error
  }
}
