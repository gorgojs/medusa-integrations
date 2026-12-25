import { MetadataRoute } from "next"
import { getBaseURL } from "@lib/util/env"
import { SITE_NOINDEX } from "@lib/util/robots"

const BASE_URL = getBaseURL().replace(/\/$/, "")

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/*/account",
          "/*/checkout",
          "/*/cart",
          "/*/order/",
          "/*/reset-password",
          "/api/",
        ],
      },
    ],
    // Crawling stays allowed when the store is closed from indexing: a crawler
    // that cannot fetch a page never sees its `noindex`.
    ...(SITE_NOINDEX ? {} : { sitemap: `${BASE_URL}/sitemap.xml` }),
    host: BASE_URL,
  }
}
