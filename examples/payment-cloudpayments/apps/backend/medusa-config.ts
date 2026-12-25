import { defineConfig, loadEnv } from "@medusajs/framework/utils";

loadEnv(process.env.NODE_ENV || "development", process.cwd());

const isProd = process.env.NODE_ENV === "production";
const CLOUDPAYMENTS_INTEGRATION_ID = "cloudpayments-1";
const redisUrl = process.env.REDIS_URL;

// create-medusa-app writes REDIS_URL into every generated .env whether Redis runs
// or not, so development requires an explicit opt-in.
const useRedis = Boolean(redisUrl) && (isProd || process.env.USE_REDIS === "true");
const useSmtp = Boolean(process.env.SMTP_HOST);
const useS3 = isProd && Boolean(process.env.S3_BUCKET);
// Off by default: the confirmation link travels by email, so turning this on
// without SMTP locks every new customer out of their account.
const requireEmailVerification =
  process.env.CUSTOMER_EMAIL_VERIFICATION === "true";

const smtpProvider = {
  resolve: "./src/modules/smtp-notification",
  id: "smtp",
  options: {
    channels: ["email"],
    host: process.env.SMTP_HOST,
    port: process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined,
    secure: process.env.SMTP_SECURE === "true",
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.SMTP_FROM,
    // Shown as the sender's name in the inbox, so the subject lines can stay
    // about the order alone.
    from_name: process.env.STORE_NAME,
    reply_to: process.env.SMTP_REPLY_TO,
  },
};

const redisModules = [
  {
    resolve: "@medusajs/medusa/cache-redis",
    options: { redisUrl: process.env.CACHE_REDIS_URL || redisUrl },
  },
  {
    resolve: "@medusajs/medusa/event-bus-redis",
    options: { redisUrl },
  },
  {
    resolve: "@medusajs/medusa/workflow-engine-redis",
    options: { redis: { url: redisUrl } },
  },
];

const s3Module = {
  resolve: "@medusajs/medusa/file",
  options: {
    providers: [
      {
        resolve: "@medusajs/medusa/file-s3",
        id: "s3",
        options: {
          file_url: `${process.env.S3_ENDPOINT}/${process.env.S3_BUCKET}`,
          access_key_id: process.env.S3_ACCESS_KEY,
          secret_access_key: process.env.S3_SECRET_KEY,
          region: process.env.S3_REGION,
          bucket: process.env.S3_BUCKET,
          endpoint: process.env.S3_ENDPOINT,
          additional_client_config: { forcePathStyle: true },
        },
      },
    ],
  },
};

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    databaseDriverOptions: { connection: { ssl: false } },
    redisUrl: useRedis ? redisUrl : undefined,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
      // A customer who signs in with email and password has to have confirmed
      // the address, including one who signed up before this was turned on.
      // The storefront handles both settings.
      ...(requireEmailVerification && {
        authVerificationsPerActor: {
          customer: [{ entity_type: "email", auth_provider: "emailpass" }],
        },
      }),
    },
    cookieOptions: {
      sameSite: "lax",
      secure: process.env.COOKIE_SECURE === "true",
    },
  },
  admin: {
    vite: () => {
      return {
        // Used only during testing, do not enable in production
        server: {
          allowedHosts: true,
        },
      };
    },
  },
  featureFlags: {
    translation: true,
  },
  plugins: [
    {
      resolve: "@gorgo/medusa-integration",
      options: {
        encryptionKey: process.env.INTEGRATION_ENCRYPTION_KEY,
        // Integration providers plug in here. Browse the catalog at
        // https://gorgojs.com/medusa/plugins?integrationModule=true or read
        // https://docs.gorgojs.com/medusa-modules/integration
        providers: [
          {
            resolve:
              "@gorgo/medusa-payment-cloudpayments/providers/integration-cloudpayments",
            id: CLOUDPAYMENTS_INTEGRATION_ID,
            options: {},
          },
        ],
      },
    },
    // Registered as its own plugin (not just referenced from `modules` below) so the
    // Admin build discovers its extensions (the i18n bundle and the notification URLs
    // widget) and the backend loads its webhook routes and subscribers.
    {
      resolve: "@gorgo/medusa-payment-cloudpayments",
      options: {},
    },
    {
      resolve: "@gorgo/medusa-event-log",
      options: {
        // The log is kept at Gorgo Logs, free on the Start plan. The storage
        // stays off until GORGO_LICENSE_KEY holds the key of a project from
        // https://app.gorgojs.com. Other storages are listed at
        // https://docs.gorgojs.com/medusa-modules/event-log/providers
        providers: [
          {
            resolve: "@gorgo/medusa-event-log/providers/event-log-gorgo",
            id: "gorgo",
          },
        ],
      },
    },
  ],
  modules: [
    { resolve: "@medusajs/medusa/translation" },
    {
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: [
          {
            resolve:
              "@gorgo/medusa-payment-cloudpayments/providers/payment-cloudpayments",
            id: "cloudpayments",
            options: {
              // must match the provider id used in the integration module above
              id: CLOUDPAYMENTS_INTEGRATION_ID,
            },
          },
        ],
      },
    },
    {
      resolve: "@medusajs/medusa/notification",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/notification-local",
            id: "local",
            options: {
              name: "Local Notification Provider",
              channels: ["feed"],
            },
          },
          ...(useSmtp ? [smtpProvider] : []),
        ],
      },
    },
    ...(useRedis ? redisModules : []),
    ...(useS3 ? [s3Module] : []),
  ],
});
