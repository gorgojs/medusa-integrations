import { loadEnv, defineConfig } from "@medusajs/framework/utils"

loadEnv(process.env.NODE_ENV || "test", process.cwd())

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    // No scheduled jobs: the specs run them themselves, so a run never lands in the middle of a test.
    workerMode: "server",
    http: {
      storeCors: process.env.STORE_CORS || "http://localhost:8000",
      adminCors: process.env.ADMIN_CORS || "http://localhost:9000",
      authCors: process.env.AUTH_CORS || "http://localhost:9000",
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
    },
  },
  modules: [
    {
      resolve: "@medusajs/medusa/file",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/file-local",
            id: "local",
            options: {
              upload_dir: "static",
              backend_url: "http://localhost:9000/static",
            },
          },
        ],
      },
    },
  ],
  plugins: [
    {
      resolve: "@gorgo/medusa-integration",
      options: {
        encryptionKey: process.env.INTEGRATION_ENCRYPTION_KEY || "supersecret",
        providers: [
          {
            resolve: "@gorgo/medusa-feed-retailcrm/providers/integration-retailcrm-feed",
            id: "linked",
            options: {},
          },
        ],
      },
    },
    {
      resolve: "@gorgo/medusa-feed",
      options: {
        providers: [
          // Feeds of this one are created through /admin/feeds.
          {
            resolve: "@gorgo/medusa-feed-retailcrm/providers/feed-retailcrm",
            id: "default",
            options: {},
          },
          // This one takes its settings from the integration above.
          {
            resolve: "@gorgo/medusa-feed-retailcrm/providers/feed-retailcrm",
            id: "linked",
            options: { id: "linked" },
          },
        ],
      },
    },
    {
      resolve: "@gorgo/medusa-feed-retailcrm",
      options: {},
    },
  ],
})
