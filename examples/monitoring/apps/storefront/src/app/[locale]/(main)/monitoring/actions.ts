"use server"

import { sdk } from "@lib/config"

/** Asks the backend to fail. When it answers with an error, the error goes on to Sentry. */
export async function breakBackend(fault: string) {
  await sdk.client.fetch(`/store/monitoring/${fault}`)
}
