const path = require("path")
const checkEnvVariables = require("./check-env-variables")
const createNextIntlPlugin = require("next-intl/plugin")
const { withSentryConfig } = require("@sentry/nextjs/config")

const withNextIntl = createNextIntlPlugin()

checkEnvVariables()

/**
 * Medusa Cloud-related environment variables
 */
const S3_HOSTNAME = process.env.MEDUSA_CLOUD_S3_HOSTNAME
const S3_PATHNAME = process.env.MEDUSA_CLOUD_S3_PATHNAME

/**
 * A backend on this machine serves product images from localhost, which the
 * image optimizer refuses to fetch unless it is told otherwise.
 */
const isLocalBackend = (() => {
  try {
    const { hostname } = new URL(process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL)
    return ["localhost", "127.0.0.1", "[::1]"].includes(hostname)
  } catch {
    return false
  }
})()

/**
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  output: "standalone",
  // Next streams metadata by default, which lands <title>, the description,
  // the canonical and every hreflang in the body instead of the head. React
  // never hoists them, so Google ignores a canonical it finds there and
  // Lighthouse, whose gatherer reads "head meta", scores the page as having no
  // description. Matching every user agent turns metadata back into part of
  // the head that ships with the shell.
  htmlLimitedBots: /.*/,
  // Emit .map files for the client bundles so production stack traces and
  // Lighthouse diagnostics resolve to real source.
  productionBrowserSourceMaps: true,
  experimental: {
    // Rewrites barrel imports into per-component deep imports so the client
    // bundle only carries the primitives we actually use, not the whole kit.
    // "radix-ui" is a single barrel re-exporting every primitive; @medusajs/ui
    // imports from it in 22 places, so DropdownMenu alone dragged in Select,
    // NavigationMenu, Menu, ScrollArea and Toast.
    optimizePackageImports: ["@medusajs/ui", "@medusajs/icons", "radix-ui"],
    // Inlines the route's CSS into <style> in the HTML instead of a
    // render-blocking <link>. The stylesheet is small enough that the extra
    // HTML bytes cost less than the extra round trip.
    inlineCss: true,
  },
  async headers() {
    return [
      {
        // Vendored flag-icons SVGs are addressed by country code and never
        // change; public/ is otherwise served with max-age=0.
        source: "/flags/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ]
  },
  // Required so Next standalone traces files from the pnpm workspace root
  outputFileTracingRoot: path.join(__dirname, "../../"),
  reactStrictMode: true,
  logging: {
    fetches: {
      fullUrl: true,
    },
  },
  images: {
    unoptimized: false,
    // Next 16 serves only the qualities listed here. Thumbnails ask for 50.
    qualities: [50, 75],
    dangerouslyAllowLocalIP: isLocalBackend,
    remotePatterns: [
      {
        protocol: "http",
        hostname: "localhost",
      },
      {
        protocol: "https",
        hostname: "s3.*.amazonaws.com",
      },
      {
        protocol: "https",
        hostname: "*.s3.*.amazonaws.com",
      },
      {
        protocol: "https",
        hostname: "*.s3.amazonaws.com",
      },
      ...(S3_HOSTNAME && S3_PATHNAME
        ? [
            {
              protocol: "https",
              hostname: S3_HOSTNAME,
              pathname: S3_PATHNAME,
            },
          ]
        : []),
    ],
  },
}

// Errors go to Gorgo Monitoring, so the build uploads nothing to Sentry and
// sends it no telemetry.
module.exports = withSentryConfig(withNextIntl(nextConfig), {
  silent: true,
  telemetry: false,
  sourcemaps: { disable: true },
})
