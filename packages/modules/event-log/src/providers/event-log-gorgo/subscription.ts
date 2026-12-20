import * as license from "@gorgo/license"
import type { LogNotice, LogNoticeAction, LogRecord } from "../../types"

/** How long a refusal holds before the gateway is asked again. */
export const BLOCK_MS = 5 * 60 * 1000

const BLOCK_ACTION: Record<"key_rejected" | "subscription_required" | "quota_exceeded", (cabinet: string) => LogNoticeAction> = {
  key_rejected: (cabinet) => ({ code: "key", href: `${cabinet}/tokens` }),
  subscription_required: (cabinet) => ({ code: "subscribe", href: cabinet }),
  quota_exceeded: (cabinet) => ({ code: "upgrade", href: cabinet }),
}

export const TARIFF_REQUIRED = "tariff_required"

/** A source whose storage bucket is used up, as the gateway names it in the rejected header. */
export const QUOTA_EXCEEDED = "quota_exceeded"

export const HEADER = {
  rejected: "gorgo-event-log-rejected",
  quota: "gorgo-event-log-quota",
  quotaLimit: "gorgo-event-log-quota-limit",
  projectUrl: "gorgo-event-log-project-url",
} as const

/** The project page the gateway names, if it is a safe link: https, or http on localhost. */
export function parseProjectUrl(value: string | null): string | undefined {
  if (!value) return undefined
  try {
    const url = new URL(value.trim())
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]"
    if (url.protocol === "https:" || (url.protocol === "http:" && local)) return url.toString()
  } catch {
    // not a URL
  }
  return undefined
}

type Coverage = "active" | "ended" | "none"

/**
 * Whether Gorgo keeps the logs of a paid package, as the license check sees it: while its
 * subscription is in force. `ended` when the subscription is over, `none` when the project never had
 * one. `active` came to `@gorgo/license` in a later minor; without it, and while the check has no
 * answer, the gateway alone decides.
 */
function packageCoverage(name: string): Coverage {
  try {
    const state = license.licenseState(name) as { state?: string; reason?: string; active?: boolean } | undefined
    if (state?.state === "failed" && state.reason === "no_subscription") return "none"
    return state?.active === false ? "ended" : "active"
  } catch {
    return "active"
  }
}

/** The cabinet page of the project the plugin's subscription belongs to, from the license check. */
function packageProjectUrl(name: string): string | undefined {
  try {
    const url = (license.licenseState(name) as { project?: { url?: string } } | undefined)?.project?.url
    return url?.startsWith("http") ? url : undefined
  } catch {
    return undefined
  }
}

export type BlockReason = "key_rejected" | "subscription_required" | "quota_exceeded"

export type SubscriptionLogger = { warn(message: string): void }

const BLOCK_MESSAGE: Record<BlockReason, string> = {
  key_rejected: "Gorgo did not accept the project key; events are not kept. Check GORGO_LICENSE_KEY.",
  subscription_required: "Gorgo keeps no events of this project: none of its paid packages has an active subscription.",
  quota_exceeded: "The Gorgo Logs quota is used up; events are not kept.",
}

/** `integration:1c=plugin_subscription_inactive, plugin:x=…` → source → reason. */
export function parseRejected(header: string | null): Map<string, string> {
  const out = new Map<string, string>()
  for (const part of (header ?? "").split(",")) {
    const [source, reason] = part.split("=").map((s) => s.trim())
    if (source) out.set(source, reason || "rejected")
  }
  return out
}

/**
 * What the provider knows about the project's right to keep its journal at Gorgo: which plugins'
 * subscriptions the license check found ended, and every answer of the gateway. Batches the gateway would
 * refuse are not sent; sources it refused are left out for five minutes, then tried again.
 */
export class Subscription {
  private block: { reason: BlockReason; until: number } | undefined
  private readonly rejected = new Map<string, { reason: string; until: number }>()
  private readonly packages = new Map<string, string>()
  private quotaLimited = false
  private spendCap = false
  private projectUrl: string | undefined

  constructor(
    private readonly logger: SubscriptionLogger | undefined,
    private readonly cabinet: () => string,
    private readonly now: () => number = Date.now,
  ) {}

  /** The package behind a source, from the journal's `onSource`. */
  setPackage(source: string, name: string | undefined): void {
    if (name) this.packages.set(source, name)
    else this.packages.delete(source)
  }

  /** Why nothing may be sent now, or nothing. */
  blocked(): BlockReason | undefined {
    if (this.block && this.block.until > this.now()) return this.block.reason
    return undefined
  }

  blockMessage(reason: BlockReason): string {
    return BLOCK_MESSAGE[reason]
  }

  /** The records the gateway would take: without refused sources and plugins whose subscription ended. */
  filter(records: LogRecord[]): LogRecord[] {
    const now = this.now()
    return records.filter((record) => {
      const refusal = this.rejected.get(record.source)
      if (refusal && refusal.until > now) return false
      const pkg = this.packages.get(record.source)
      return !pkg || packageCoverage(pkg) === "active"
    })
  }

  /** Reads the gateway's answer to a batch. Returns the reason to drop it, if any. */
  onResponse(status: number, headers: Headers, body: string): BlockReason | undefined {
    const now = this.now()
    this.projectUrl = parseProjectUrl(headers.get(HEADER.projectUrl))
    if (status === 401) return this.setBlock("key_rejected", now)
    if (status === 402) {
      return this.setBlock(/quota_exceeded/.test(body) ? "quota_exceeded" : "subscription_required", now)
    }
    if (status < 200 || status >= 300) return undefined

    if (this.block) this.block = undefined
    for (const [source, reason] of parseRejected(headers.get(HEADER.rejected))) {
      const previous = this.rejected.get(source)
      if (!previous || previous.until <= now) {
        this.logger?.warn(`[event-log-gorgo] events of ${source} are not kept at Gorgo: ${reason}.`)
      }
      this.rejected.set(source, { reason, until: now + BLOCK_MS })
    }
    this.quotaLimited = headers.get(HEADER.quota) === "limited"
    this.spendCap = this.quotaLimited && headers.get(HEADER.quotaLimit) === "cap"
    return undefined
  }

  private setBlock(reason: BlockReason, now: number): BlockReason {
    if (this.block?.reason !== reason) this.logger?.warn(`[event-log-gorgo] ${BLOCK_MESSAGE[reason]}`)
    this.block = { reason, until: now + BLOCK_MS }
    return reason
  }

  /** Sources left out of the batches right now, by the gateway or by the license check. */
  deniedSources(): string[] {
    return [...new Set([...this.sourcesWithEndedPlugin(), ...this.sourcesNeedingTariff(), ...this.sourcesOverQuota()])].sort()
  }

  private sourcesWithEndedPlugin(): string[] {
    const now = this.now()
    const out = new Set<string>()
    for (const [source, refusal] of this.rejected) {
      if (refusal.until > now && refusal.reason !== TARIFF_REQUIRED && refusal.reason !== QUOTA_EXCEEDED) out.add(source)
    }
    for (const [source, pkg] of this.packages) if (packageCoverage(pkg) === "ended") out.add(source)
    return [...out].sort()
  }

  private sourcesNeedingTariff(): string[] {
    const now = this.now()
    const out: string[] = []
    for (const [source, refusal] of this.rejected) {
      if (refusal.until > now && refusal.reason === TARIFF_REQUIRED) out.push(source)
    }
    for (const [source, pkg] of this.packages) if (packageCoverage(pkg) === "none") out.push(source)
    return [...new Set(out)].sort()
  }

  private sourcesOverQuota(): string[] {
    const now = this.now()
    const out: string[] = []
    for (const [source, refusal] of this.rejected) {
      if (refusal.until > now && refusal.reason === QUOTA_EXCEEDED) out.push(source)
    }
    return out.sort()
  }

  notices(): LogNotice[] {
    const notices: LogNotice[] = []
    const blocked = this.blocked() ?? (this.block ? this.block.reason : undefined)
    if (blocked) {
      const action = BLOCK_ACTION[blocked](this.cabinet())
      if (blocked === "quota_exceeded" && this.projectUrl) action.href = this.projectUrl
      notices.push({ level: "error", code: blocked, message: BLOCK_MESSAGE[blocked], action })
    }

    const sources = this.sourcesWithEndedPlugin()
    if (sources.length) {
      notices.push({
        level: "warning",
        code: "sources_rejected",
        message: `Events of ${sources.join(", ")} are not kept at Gorgo: the subscription to the plugin has ended.`,
        sources,
        action: { code: "renew", href: this.projectUrlOf(sources) ?? this.cabinet() },
      })
    }
    const uncovered = this.sourcesNeedingTariff()
    if (!blocked && uncovered.length) {
      notices.push({
        level: "info",
        code: "sources_need_tariff",
        message: `Events of ${uncovered.join(", ")} are not kept at Gorgo: Gorgo keeps the logs of paid packages while their subscription is active.`,
        sources: uncovered,
      })
    }
    const overQuota = this.sourcesOverQuota()
    if (!blocked && overQuota.length) {
      notices.push({
        level: "warning",
        code: "sources_over_quota",
        message: `Events of ${overQuota.join(", ")} are not kept at Gorgo: the storage of these sources on the project's plan is used up.`,
        sources: overQuota,
        action: { code: "upgrade", href: this.projectUrl ?? this.cabinet() },
      })
    }
    if (!blocked && this.spendCap) {
      notices.push({
        level: "warning",
        code: "quota_cap",
        message:
          "The spend cap of the Gorgo Logs volume is reached: only warnings and errors are kept until the cap is raised or the next billing period starts.",
        action: { code: "cap", href: this.projectUrl ?? this.cabinet() },
      })
    } else if (!blocked && this.quotaLimited) {
      notices.push({
        level: "warning",
        code: "quota_limited",
        message: "The Gorgo Logs quota is almost used up: only warnings and errors are kept.",
        action: { code: "upgrade", href: this.projectUrl ?? this.cabinet() },
      })
    }
    return notices
  }

  private projectUrlOf(sources: string[]): string | undefined {
    for (const source of sources) {
      const pkg = this.packages.get(source)
      const url = pkg ? packageProjectUrl(pkg) : undefined
      if (url) return url
    }
    return undefined
  }
}
