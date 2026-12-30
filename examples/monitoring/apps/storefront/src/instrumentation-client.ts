import { DSN, dataCollection, tagRequestId } from "@lib/monitoring/sentry-options"
import * as Sentry from "@sentry/nextjs"

Sentry.init({
  dsn: DSN,
  enabled: Boolean(DSN),
  dataCollection,
  integrations: [Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] })],
  beforeSend: tagRequestId,
})

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
