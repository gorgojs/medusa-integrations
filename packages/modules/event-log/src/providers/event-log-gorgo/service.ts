import { EventLogExportRejected } from "../../modules/event-log/utils"
import type { EventLogSourceInfo, LogCheckResult, LogNotice, LogRecord, LogResource } from "../../types"
import { VictoriaLogsProvider, type VictoriaLogsOptions } from "../event-log-victorialogs/service"
import { SourceUploader, type UploadLogger } from "./source-upload"
import { Subscription } from "./subscription"

export type GorgoEventLogOptions = Omit<VictoriaLogsOptions, "url" | "headers"> & {
  /** Project key. Defaults to `GORGO_LICENSE_KEY`. */
  license?: string
}

/** Gorgo's own host for a part of it; only the domain follows the key, as in the license check. */
const gorgoUrl = (part: "i" | "api" | "app", license: string): string => {
  const domain = license.startsWith("gorgo_live_ru_") ? "ru" : "com"
  return `https://${part}.gorgojs.${domain}`
}

/** The host of a URL; none for a path such as Medusa's default `admin.backendUrl` of "/". */
const urlHost = (url: string | undefined): string | undefined => {
  if (!url || url.startsWith("/")) return undefined
  try {
    return new URL(url).hostname || undefined
  } catch {
    return undefined
  }
}

/**
 * The journal stored by Gorgo: VictoriaLogs behind Gorgo's gateway, one tenant per project. The project
 * key from `GORGO_LICENSE_KEY` is the only credential; the gateway maps it to the project, so nothing in
 * an event says whose it is. Needs no options. Without a key the provider is off and says why.
 *
 * The events carry only their names and English text. The catalogs that translate them go to
 * Gorgo's API separately, once per change of a source (`onSource`).
 */
export class GorgoEventLogProvider extends VictoriaLogsProvider<GorgoEventLogOptions & VictoriaLogsOptions> {
  static identifier = "event-log-gorgo"

  private readonly sources_: SourceUploader
  private readonly subscription_: Subscription
  private readonly backendUrl_: string | undefined

  constructor(cradle: Record<string, unknown>, options?: GorgoEventLogOptions & VictoriaLogsOptions) {
    super(cradle, options)
    let logger: UploadLogger | undefined
    try {
      logger = cradle?.logger as UploadLogger | undefined
    } catch {
      // The container has no logger.
    }
    this.sources_ = new SourceUploader({
      url: () => `${this.apiUrl()}/v1/event-log/sources`,
      headers: () => this.headers(),
      fetch: () => this.fetch_,
      logger,
    })
    this.subscription_ = new Subscription(logger, () => this.cabinetUrl())
    try {
      const config = cradle?.configModule as { admin?: { backendUrl?: string } } | undefined
      this.backendUrl_ = config?.admin?.backendUrl
    } catch {
      // The container has no config.
    }
  }

  static validateOptions(): void {
    // No required options: the key comes from the environment, the address is ours.
  }

  private license(): string {
    return (this.options_.license ?? process.env.GORGO_LICENSE_KEY ?? "").trim()
  }

  protected baseUrl(): string {
    return (process.env.GORGO_EVENTS_URL || gorgoUrl("i", this.license())).replace(/\/+$/, "")
  }

  /** Where the catalogs go: Gorgo's API, not the log gateway. */
  protected apiUrl(): string {
    return (process.env.GORGO_API_URL || gorgoUrl("api", this.license())).replace(/\/+$/, "")
  }

  protected cabinetUrl(): string {
    return (process.env.GORGO_CABINET_URL || gorgoUrl("app", this.license())).replace(/\/+$/, "")
  }

  /** The gateway takes OTLP on the standard path and forwards it to VictoriaLogs. */
  protected insertPath(): string {
    return "/v1/logs"
  }

  /** Reads take the same LogsQL form, on the gateway's own path rather than VictoriaLogs'. */
  protected selectPath(): string {
    return "/v1/logs/query"
  }

  protected headers(): Record<string, string> {
    return { Authorization: `Bearer ${this.license()}` }
  }

  /**
   * The backend's host, as the license check takes it: `MEDUSA_BACKEND_URL`, else `admin.backendUrl`.
   * The gateway matches it against the project's environments and names the environment itself.
   */
  protected resourceExtra(): LogResource {
    const host = urlHost(process.env.MEDUSA_BACKEND_URL) ?? urlHost(this.backendUrl_)
    return host ? { "gorgo.host": host.toLowerCase() } : {}
  }

  /**
   * Leaves out what the gateway would refuse: everything while it refuses the project, the sources
   * it refused and the plugins whose subscription ended. A dropped batch is reported once per reason.
   */
  async export(records: LogRecord[], resource: LogResource): Promise<void> {
    const blocked = this.subscription_.blocked()
    if (blocked) throw new EventLogExportRejected(this.subscription_.blockMessage(blocked))
    const kept = this.subscription_.filter(records)
    if (!kept.length) return
    await super.export(kept, resource)
  }

  protected onExportResponse(response: Response, body: string): void {
    const blocked = this.subscription_.onResponse(response.status, response.headers, body)
    if (blocked) throw new EventLogExportRejected(this.subscription_.blockMessage(blocked))
  }

  notices(): LogNotice[] {
    return this.enabled().ok ? this.subscription_.notices() : []
  }

  enabled(): LogCheckResult {
    return this.license()
      ? { ok: true }
      : { ok: false, detail: "GORGO_LICENSE_KEY is not set, so the journal is not sent to Gorgo." }
  }

  async check(): Promise<LogCheckResult> {
    const enabled = this.enabled()
    if (!enabled.ok) return enabled
    const blocked = this.subscription_.blocked()
    if (blocked) return { ok: false, detail: this.subscription_.blockMessage(blocked) }
    const result = await super.check()
    if (!result.ok) return result
    const notes = this.subscription_.notices().map((notice) => notice.message)
    return notes.length ? { ok: true, detail: notes.join(" ") } : result
  }

  /** Each new or changed source of the journal: its catalog goes to Gorgo in the background. */
  onSource(info: EventLogSourceInfo): void {
    if (!this.enabled().ok) return
    this.subscription_.setPackage(info.source, info.package?.name)
    this.sources_.add(info)
  }

  async shutdown(): Promise<void> {
    await this.sources_.shutdown()
  }
}
