import type { Metadata } from "next"

export const NOINDEX: Metadata["robots"] = { index: false, follow: false }

/** Kept out of the index, while the links on the page are still crawled. */
export const NOINDEX_FOLLOW: Metadata["robots"] = { index: false, follow: true }

/**
 * `NEXT_PUBLIC_NOINDEX=true` closes the whole storefront from search indexing
 * (a demo or staging copy): `noindex` on every page, an empty sitemap and no
 * sitemap line in robots.txt. Unset, or any other value, leaves the store
 * indexable. The variable is read at build time, like every NEXT_PUBLIC_ one.
 */
export const SITE_NOINDEX = process.env.NEXT_PUBLIC_NOINDEX === "true"

/**
 * Robots metadata for the whole storefront, for the root layout. A child
 * segment's `robots` replaces the parent's, but every `robots` set below it
 * (`NOINDEX`, `NOINDEX_FOLLOW`) already has `index: false`, and a child that
 * sets none inherits this one, so no page can turn indexing back on.
 */
export const SITE_ROBOTS: Metadata["robots"] = SITE_NOINDEX
  ? NOINDEX
  : undefined
