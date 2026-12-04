import { loadEnv, defineConfig } from "@medusajs/framework/utils"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

/**
 * A store with every kind of event log writer:
 *
 * - its own code (`src/subscribers`, `src/jobs`), under `app:*` sources;
 * - Medusa itself, through the bridge of its events (`medusa`);
 * - T-Kassa, through the integration module (`integration:tkassa`);
 * - YooKassa, through the integration module with two instances (`integration:yookassa`).
 *
 * The journal is kept in VictoriaLogs when `VICTORIALOGS_URL` is set, in the memory of this process
 * otherwise. The seed and demo scripts run in their own process, so they need VictoriaLogs.
 * `EVENT_LOG` picks another setup, see `eventLogPlugins`.
 */
const VICTORIALOGS_URL = process.env.VICTORIALOGS_URL

const EVENT_LOG_MODES = ["off", "none", "local", "victorialogs"] as const

/**
 * The journal by `EVENT_LOG`:
 *
 * - `off`: `@gorgo/medusa-event-log` left out of the config, as in a store that never added it. The
 *   writers go on writing to stdout, and Admin has no journal page;
 * - `none`: the module without a storage. The journal page says none is configured;
 * - `local`: the memory of this process;
 * - `victorialogs`: VictoriaLogs at `VICTORIALOGS_URL`.
 *
 * Without `EVENT_LOG`, `victorialogs` when `VICTORIALOGS_URL` is set and `local` otherwise.
 */
function eventLogPlugins() {
  const mode = process.env.EVENT_LOG || (VICTORIALOGS_URL ? "victorialogs" : "local")
  if (!(EVENT_LOG_MODES as readonly string[]).includes(mode)) {
    throw new Error(`EVENT_LOG must be one of ${EVENT_LOG_MODES.join(", ")}, got "${mode}"`)
  }
  if (mode === "off") return []
  if (mode === "victorialogs" && !VICTORIALOGS_URL) {
    throw new Error("EVENT_LOG=victorialogs needs VICTORIALOGS_URL, e.g. http://localhost:9428")
  }
  const providers =
    mode === "victorialogs"
      ? [
          // Your own VictoriaLogs: the journal outlives a restart and is shared by every process.
          {
            resolve: "@gorgo/medusa-event-log/providers/event-log-victorialogs",
            id: "victorialogs",
            options: { url: VICTORIALOGS_URL },
          },
        ]
      : mode === "local"
        ? [
            // The memory of this process: for a first look, gone after a restart.
            { resolve: "@gorgo/medusa-event-log/providers/event-log-local", id: "local" },
          ]
        : []
  return [
    {
      resolve: "@gorgo/medusa-event-log",
      options: {
        // Medusa's own events, written under the source `medusa`. `order.*` is every order event
        // of Medusa's core; without the option the journal writes a short default list.
        events: ["order.*", "order-edit.*", "payment.captured", "payment.refunded", "customer.created"],
        providers,
      },
    },
  ]
}
const TKASSA = "@gorgo/medusa-payment-tkassa/providers"
const YOOKASSA = "@gorgo/medusa-payment-yookassa/providers"

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
    },
  },
  modules: [
    {
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: [
          // Both keep the shop's credentials in their integration, entered in Admin. `options.id`
          // names the integration's instance the payment provider takes them from.
          { resolve: `${TKASSA}/payment-tkassa`, id: "tkassa", options: { id: "main" } },
          { resolve: `${YOOKASSA}/payment-yookassa`, id: "yookassa", options: { id: "main" } },
          { resolve: `${YOOKASSA}/payment-yookassa`, id: "yookassa-second", options: { id: "second" } },
        ],
      },
    },
  ],
  plugins: [
    ...eventLogPlugins(),
    {
      resolve: "@gorgo/medusa-integration",
      options: {
        // The integration encrypts the secrets it keeps, such as T-Kassa's password.
        encryptionKey: process.env.INTEGRATION_ENCRYPTION_KEY || "event-log-example-encryption-key",
        providers: [
          { resolve: `${TKASSA}/integration-tkassa`, id: "main", options: {} },
          { resolve: `${YOOKASSA}/integration-yookassa`, id: "main", options: {} },
          { resolve: `${YOOKASSA}/integration-yookassa`, id: "second", options: {} },
        ],
      },
    },
    // Registered as plugins too, so Admin loads their texts: the integration pages and the names
    // of their events in the journal.
    { resolve: "@gorgo/medusa-payment-tkassa", options: {} },
    { resolve: "@gorgo/medusa-payment-yookassa", options: {} },
  ],
})
