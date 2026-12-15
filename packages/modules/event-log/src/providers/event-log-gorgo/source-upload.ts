import type { EventLogSourceInfo } from "../../types"

type FetchLike = typeof fetch

/** The source the journal writes Medusa's own events under. */
const MEDUSA_SOURCE = "medusa"

export type UploadLogger = { warn: (message: string) => void }

export type SourceUploadOptions = {
  /** Where the sources go, read on every request. */
  url: () => string
  headers: () => Record<string, string>
  fetch: () => FetchLike
  logger?: UploadLogger
  /** Wait before the first request, so the sources a start registers go in one request. */
  delayMs?: number
  batchSize?: number
  minRetryMs?: number
  maxRetryMs?: number
  timeoutMs?: number
}

type SentSource = {
  source: string
  hash: string
  label?: string
  package?: EventLogSourceInfo["package"]
  catalog?: EventLogSourceInfo["catalog"]
  translations?: EventLogSourceInfo["translations"]
}

/** What decides whether a source has to be sent again: its content, label and package. */
function identity(info: EventLogSourceInfo): string {
  return JSON.stringify([info.hash, info.label ?? null, info.package?.name ?? null, info.package?.version ?? null])
}

function head(info: EventLogSourceInfo): SentSource {
  const sent: SentSource = { source: info.source, hash: info.hash }
  if (info.label !== undefined) sent.label = info.label
  if (info.package) sent.package = info.package
  return sent
}

/** A failed request: `retry` says whether the same request may pass later. */
class UploadFailed extends Error {
  constructor(
    message: string,
    readonly retry: boolean,
    readonly status?: number,
    readonly retryAfterMs?: number
  ) {
    super(message)
  }
}

function retryAfter(response: Response): number | undefined {
  const value = response.headers.get("retry-after")
  if (!value) return undefined
  const seconds = Number(value)
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
  const date = Date.parse(value)
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now())
}

async function drain(response: Response): Promise<string> {
  try {
    return await response.text()
  } catch {
    return ""
  }
}

/**
 * Sends the catalogs of the journal's sources to Gorgo, so the cloud translates the events as Admin
 * does. Two steps: first only the hashes, then the content of the ones Gorgo does not have yet —
 * Gorgo's own packages are the same for every project, so the second step is rare.
 *
 * In the background, one request at a time, retried with a growing pause; a source with the same
 * hash, label and package is not sent twice in one process. Nothing here throws to the caller.
 */
export class SourceUploader {
  private readonly pending = new Map<string, EventLogSourceInfo>()
  private readonly sent = new Map<string, string>()
  private timer?: ReturnType<typeof setTimeout>
  private running?: Promise<void>
  private attempt = 0
  private retryAfterMs?: number
  private refused = false
  private warned = new Set<string>()

  private readonly delayMs: number
  private readonly batchSize: number
  private readonly minRetryMs: number
  private readonly maxRetryMs: number
  private readonly timeoutMs: number

  constructor(private readonly options: SourceUploadOptions) {
    this.delayMs = options.delayMs ?? 1000
    this.batchSize = options.batchSize ?? 20
    this.minRetryMs = options.minRetryMs ?? 1000
    this.maxRetryMs = options.maxRetryMs ?? 5 * 60 * 1000
    this.timeoutMs = options.timeoutMs ?? 10_000
  }

  add(info: EventLogSourceInfo): void {
    if (this.refused || !info?.source || !info.hash) return
    // Medusa's own events: the journal's bridge declares the same catalog in every store, and Gorgo
    // takes catalogs of integrations, plugins and store code only. Sent along, it fails the request.
    if (info.source === MEDUSA_SOURCE) return
    const key = identity(info)
    const queued = this.pending.get(info.source)
    if (queued ? identity(queued) === key : this.sent.get(info.source) === key) return
    this.pending.set(info.source, info)
    this.schedule(this.delayMs)
  }

  /** Waits for the request in flight, at most `ms`, and sends nothing after. */
  async shutdown(ms = 5000): Promise<void> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
    this.refused = true
    const running = this.running
    if (!running) return
    let timeout: ReturnType<typeof setTimeout> | undefined
    await Promise.race([running, new Promise<void>((resolve) => (timeout = setTimeout(resolve, ms)))])
    if (timeout) clearTimeout(timeout)
  }

  private schedule(ms: number): void {
    if (this.timer || this.running || this.refused || !this.pending.size) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.running = this.run().finally(() => {
        this.running = undefined
        const pause = this.retryAfterMs ?? (this.attempt ? this.backoff() : 0)
        this.retryAfterMs = undefined
        this.schedule(pause)
      })
    }, ms)
    this.timer.unref?.()
  }

  private backoff(): number {
    return Math.min(this.maxRetryMs, this.minRetryMs * 2 ** (this.attempt - 1))
  }

  private async run(): Promise<void> {
    const batch = [...this.pending.values()].slice(0, this.batchSize)
    try {
      const missing = new Set(await this.post(batch.map(head)))
      if (missing.size) {
        const content = batch
          .filter((info) => missing.has(info.hash))
          .map((info) => ({ ...head(info), catalog: info.catalog ?? {}, translations: info.translations ?? {} }))
        const still = await this.post(content)
        if (still.length) {
          throw new UploadFailed(`Gorgo still misses ${still.length} catalog(s) after they were sent`, true)
        }
      }
      for (const info of batch) {
        this.sent.set(info.source, identity(info))
        if (this.pending.get(info.source) === info) this.pending.delete(info.source)
      }
      this.attempt = 0
      this.warned.delete("retry")
    } catch (error) {
      this.failed(error, batch)
    }
  }

  private failed(error: unknown, batch: EventLogSourceInfo[]): void {
    const failure =
      error instanceof UploadFailed ? error : new UploadFailed((error as Error)?.message ?? String(error), true)
    if (failure.status === 401 || failure.status === 403) {
      this.refused = true
      this.pending.clear()
      this.warnOnce(
        "refused",
        `[gorgo-event-log] Gorgo refused the project key (${failure.status}), so event catalogs are not sent; check GORGO_LICENSE_KEY`
      )
      return
    }
    if (!failure.retry) {
      for (const info of batch) if (this.pending.get(info.source) === info) this.pending.delete(info.source)
      this.attempt = 0
      this.warn(`[gorgo-event-log] event catalogs of ${batch.map((i) => i.source).join(", ")} were not sent: ${failure.message}`)
      return
    }
    this.attempt += 1
    this.retryAfterMs = failure.retryAfterMs === undefined ? undefined : Math.min(this.maxRetryMs, failure.retryAfterMs)
    if (this.attempt === 1) {
      this.warnOnce("retry", `[gorgo-event-log] event catalogs are not sent yet, retrying: ${failure.message}`)
    }
  }

  /** One request; the hashes Gorgo does not have. */
  private async post(sources: SentSource[]): Promise<string[]> {
    const body = JSON.stringify({ sources })
    let response: Response
    try {
      response = await this.options.fetch()(this.options.url(), {
        method: "POST",
        headers: { ...this.options.headers(), "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch (error) {
      throw new UploadFailed(`request failed: ${(error as Error)?.message ?? error}`, true)
    }
    const text = await drain(response)
    if (response.status === 413) {
      throw new UploadFailed(`the request of ${body.length} bytes is too large (413)`, false, 413)
    }
    if (!response.ok) {
      const status = response.status
      const retry = status === 404 || status === 408 || status === 429 || status >= 500
      throw new UploadFailed(
        `${status}${text ? `: ${text.slice(0, 200)}` : ""}`,
        retry,
        status,
        status === 429 ? retryAfter(response) : undefined
      )
    }
    try {
      const parsed = JSON.parse(text) as { missing?: unknown }
      return Array.isArray(parsed?.missing) ? parsed.missing.filter((h): h is string => typeof h === "string") : []
    } catch {
      return []
    }
  }

  private warnOnce(key: string, message: string): void {
    if (this.warned.has(key)) return
    this.warned.add(key)
    this.warn(message)
  }

  private warn(message: string): void {
    try {
      this.options.logger?.warn(message)
    } catch {
      // A logger must not break the upload.
    }
  }
}
