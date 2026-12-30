import { findRequestId } from "./request-id"

/** Shared by the browser and the server. Nothing is sent while the DSN is empty. */
export const DSN = process.env.NEXT_PUBLIC_GORGO_MONITOR_DSN

/**
 * Version 11 of the SDK collects personal data unless told otherwise, so every category is listed:
 * no IP addresses, cookies, headers, bodies, query strings or local variables.
 */
export const dataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  hostName: false,
  stackFrameVariables: false,
}

/** Puts the id of the failed backend request into the `request_id` tag of the event. */
export function tagRequestId<E extends { tags?: Record<string, unknown> }>(
  event: E,
  hint: { originalException?: unknown }
): E {
  const requestId = findRequestId(hint.originalException)
  if (requestId) {
    event.tags = { ...event.tags, request_id: requestId }
  }
  return event
}
