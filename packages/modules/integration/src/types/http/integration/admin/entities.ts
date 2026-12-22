import type { I18nKey, CategoryKind, IntegrationLastTest } from "../../../integration"
import type {
  DiffEntry,
  IntegrationChangeType,
} from "../../../integration/history"

/** One declared integration instance (registration) merged with its current row state. */
export interface IntegrationOverviewItem {
  provider_id: string
  identifier: string
  /** The registration `id`, or `default` for a registration without one. */
  instance_id: string
  category: CategoryKind
  display_name: I18nKey
  /** Descriptor description (i18n key) — shown in the list's Description column. */
  description?: I18nKey
  /** Descriptor icon — any `<img src>` string (data URI / URL / `/static` path). */
  icon?: string
  /** Plugin package version (from package.json), or null if unresolved. */
  version: string | null
  /** Plugin author name (package.json author, else npm-scope-derived), or null. */
  author: string | null
  /** Author link (package.json author.url / homepage), or null. */
  author_url: string | null
  has_test_connection: boolean
  is_configured: boolean
  is_enabled: boolean
  /** Stored config passes full validation (all required fields + cross-section rules). */
  is_complete: boolean
  last_test: IntegrationLastTest | null
}

/** Client-facing view of an integration record — secrets are never included. */
export interface MaskedIntegration {
  id: string
  provider_id: string
  category: CategoryKind
  title: string | null
  is_enabled: boolean
  /** Secret option keys that currently have a stored value (per field; the value is never sent). */
  configured_secrets: string[]
  last_test: IntegrationLastTest | null
  values: Record<string, unknown>
  /** Free-form data, as on any Medusa entity. The module never reads it. */
  metadata: Record<string, unknown> | null
}

/** One paid term of an integration's subscription, in major units of its currency. */
export interface CatalogTerm {
  /** 31 is a month, 93 a quarter, 365 a year. */
  days: number
  amount: number
  /** ISO 4217, uppercase. */
  currencyCode: string
}

/**
 * How the Gorgo Store sells an integration. The catalog API fills it in for a paid integration;
 * a free one has none. The card shows the monthly term, or a yearly one divided by 12, or the
 * cheapest one after "from", and a buy button that opens `checkoutUrl`.
 */
export interface CatalogPricing {
  /** Paid terms, shortest first. */
  terms: CatalogTerm[]
  /** The 31-day term, or null when there is none. */
  monthly: CatalogTerm | null
  /** Dropped at the catalog boundary unless it is an absolute https URL — see `isSafeHref`. */
  checkoutUrl: string
}

export type CatalogQualityStatus = "pass" | "fail" | "unverified"

/** The Quality Score of a package: four groups of checks, as gorgojs.com counts them. */
export interface CatalogQuality {
  /** The checked version of the package. */
  version: string | null
  /** The Medusa version it was checked on. */
  medusa: string
  checkedAt: string
  groups: Record<
    "secure" | "compatible" | "maintained" | "documented",
    { status: CatalogQualityStatus; passed: number; total: number; notChecked: number }
  >
}

/** One integration in the Gorgo catalog (from the live Gorgo API, with an offline yml fallback). */
export interface CatalogIntegration {
  integrationId: string
  slug: string
  npm: string
  category: string
  author: string
  authorLocalized: string
  label: string
  shortDescription: string
  /** Public source repository. A paid integration has none, its source is private. */
  repository?: string
  /** Dropped at the catalog boundary unless it is an absolute https URL — see `isSafeHref`. */
  docsUrl?: string
  /**
   * Markdown setup guide shown in the Admin install drawer, per locale. Either locale may be
   * absent: the catalog boundary keeps a locale only when it is a usable string, so a
   * single-locale snippet is common, not malformed.
   */
  docsSnippet?: { en?: string; ru?: string }
  /** Icon URL (relative to the Gorgo host). */
  icon: string
  stars: number | null
  /** Downloads in the last 30 days. Null for a paid package, npm does not have it. */
  downloads: number | null
  /** The Quality Score of the package. Absent when Gorgo has not checked it, and in the yml fallback. */
  quality?: CatalogQuality
  /** Set when the Gorgo Store sells the integration. The yml fallback never has it. */
  pricing?: CatalogPricing
  /** Stores running the integration. Absent until the catalog counts them; the yml fallback never has it. */
  activeInstalls?: number
}

/** A catalog entry merged with local install state. */
export interface CatalogItem extends CatalogIntegration {
  /** True when a provider with this `integrationId` is registered in this project. */
  installed: boolean
  /** The registered `provider_id` when installed, else null. */
  provider_id: string | null
}

/**
 * One entry of the settings change history. `ip`, `user_agent` and `request_id` are returned by
 * the detail route only. Secret values never appear in `diff`.
 */
export interface AdminIntegrationChange {
  id: string
  created_at: string
  actor_type: string
  actor_id: string | null
  actor_label: string | null
  change_type: IntegrationChangeType
  provider_id: string
  diff: DiffEntry[]
  /** Free-form data of whoever recorded the change. The module never reads it. */
  metadata: Record<string, unknown> | null
  request_id?: string | null
  ip?: string | null
  user_agent?: string | null
}
