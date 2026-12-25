import { loadEnv, defineConfig } from "@medusajs/framework/utils"

loadEnv(process.env.NODE_ENV || "test", process.cwd())

/** Two sites of one merchant: each instance has its own keys, seeded by the tests. */
const INSTANCES = [
  { instanceId: "cloudpayments-1", paymentId: "cloudpayments" },
  { instanceId: "cloudpayments-2", paymentId: "cloudpayments-2" },
]

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    http: {
      storeCors: process.env.STORE_CORS || "http://localhost:8000",
      adminCors: process.env.ADMIN_CORS || "http://localhost:9000",
      authCors: process.env.AUTH_CORS || "http://localhost:9000",
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
    },
  },
  plugins: [
    {
      resolve: "@gorgo/medusa-integration",
      options: {
        encryptionKey: process.env.INTEGRATION_ENCRYPTION_KEY || "supersecret",
        providers: INSTANCES.map(({ instanceId }) => ({
          resolve: "@gorgo/medusa-payment-cloudpayments/providers/integration-cloudpayments",
          id: instanceId,
          options: {},
        })),
      },
    },
    {
      resolve: "@gorgo/medusa-payment-cloudpayments",
      options: {},
    },
  ],
  modules: [
    {
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: INSTANCES.map(({ instanceId, paymentId }) => ({
          resolve: "@gorgo/medusa-payment-cloudpayments/providers/payment-cloudpayments",
          id: paymentId,
          // must match the provider id used in the integration module above
          options: { id: instanceId },
        })),
      },
    },
  ],
})
