import type { SubscriberConfig } from "@medusajs/framework"

/** Fails on purpose. Only GET /store/monitoring/subscriber emits the event. */
export default async function demoFailedHandler() {
  throw new Error("demo: subscriber failed")
}

export const config: SubscriberConfig = { event: "demo.failed" }
