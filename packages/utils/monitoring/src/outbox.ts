import { spawnSync } from "node:child_process"
import { encodeBatch, type Queued } from "./otlp"
import type { LogEntry } from "./types"

/**
 * The outbox of the collector: entries are buffered and leave in the background as OTLP protobuf.
 * Nothing here may write to the logger or `console`: the collector reads both, and a failed request
 * would produce new entries forever. The state is in `stats` instead.
 */

const BATCH_SIZE = 100
const MAX_BATCH_SIZE = 500
const MAX_QUEUE = 5_000
const FLUSH_INTERVAL_MS = 1_000
const REQUEST_TIMEOUT_MS = 10_000
const MAX_BACKOFF_MS = 60_000
const EXIT_TIMEOUT_MS = 2_000

export type Outbox = ReturnType<typeof createOutbox>

export function createOutbox(url: string, key: string) {
  const stats = { sent: 0, dropped: 0, lastError: undefined as string | undefined }
  let queue: Queued[] = []
  let inFlight: Queued[] = []
  let timer: NodeJS.Timeout | undefined
  let sending: Promise<void> | undefined
  let failures = 0

  function enqueue(entry: LogEntry): void {
    queue.push({ entry, timeMs: Date.now() })
    if (queue.length > MAX_QUEUE) {
      stats.dropped += queue.length - MAX_QUEUE
      queue = queue.slice(-MAX_QUEUE)
    }
    // While the service is failing, the backoff decides when to try again
    if (failures || sending) return
    if (entry.level === "error" || queue.length >= BATCH_SIZE) schedule(0)
    else if (!timer) schedule(FLUSH_INTERVAL_MS)
  }

  /** Sends everything queued. Stops at the first failure instead of spinning. */
  async function flush(): Promise<void> {
    do {
      await send()
    } while (queue.length && !failures)
  }

  /**
   * Medusa ends with `process.exit`, both after a graceful shutdown and right after it logs why it
   * could not start. Nothing asynchronous runs past that call, so what is left goes out in `exit`.
   */
  function flushOnShutdown(): void {
    process.on("exit", sendRestSync)
    for (const signal of ["SIGTERM", "SIGINT"] as const) {
      process.once(signal, () => {
        // Medusa adds its handler once it listens. Before that, ours alone would cancel the default exit.
        if (process.listenerCount(signal) === 0) {
          void flush().finally(() => process.kill(process.pid, signal))
          return
        }
        void flush()
      })
    }
  }

  /**
   * A child process sends the rest while this one waits for it, `EXIT_TIMEOUT_MS` at most. A batch
   * still in flight is sent again: a double is better than a lost last error.
   */
  function sendRestSync(): void {
    const rest = inFlight.concat(queue).slice(-MAX_BATCH_SIZE)
    if (!rest.length) return
    const script = `
      const chunks = []
      process.stdin.on("data", (chunk) => chunks.push(chunk)).on("end", () =>
        fetch(process.env.TARGET, {
          method: "POST",
          headers: { "content-type": "application/x-protobuf", authorization: "Bearer " + process.env.KEY },
          body: Buffer.concat(chunks),
        }).catch(() => {}))`
    try {
      spawnSync(process.execPath, ["-e", script], {
        input: encodeBatch(rest),
        env: { TARGET: `${url}/v1/logs`, KEY: key },
        stdio: ["pipe", "ignore", "ignore"],
        timeout: EXIT_TIMEOUT_MS,
      })
    } catch {
      // The process is ending anyway
    }
  }

  function schedule(delayMs: number): void {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      void send()
    }, delayMs)
    timer.unref()
  }

  /** One request at a time: concurrent callers share the one in flight. */
  function send(): Promise<void> {
    sending ??= sendBatch().finally(() => {
      sending = undefined
      if (!queue.length) return
      if (failures) schedule(Math.min(MAX_BACKOFF_MS, 1_000 * 2 ** (failures - 1)))
      else schedule(queue.length >= BATCH_SIZE ? 0 : FLUSH_INTERVAL_MS)
    })
    return sending
  }

  async function sendBatch(): Promise<void> {
    const batch = queue.slice(0, MAX_BATCH_SIZE)
    if (!batch.length) return
    queue = queue.slice(batch.length)
    inFlight = batch
    try {
      const res = await fetch(`${url}/v1/logs`, {
        method: "POST",
        headers: { "content-type": "application/x-protobuf", authorization: `Bearer ${key}` },
        body: new Uint8Array(encodeBatch(batch)),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
      await res.arrayBuffer()
      if (res.ok) {
        stats.sent += batch.length
        failures = 0
        return
      }
      stats.lastError = `HTTP ${res.status}`
      // The same batch would be refused again
      if (res.status < 500 && res.status !== 429) {
        stats.dropped += batch.length
        failures = 0
        return
      }
    } catch (error) {
      stats.lastError = error instanceof Error ? error.message : String(error)
    } finally {
      inFlight = []
    }
    failures += 1
    queue = batch.concat(queue)
  }

  return { enqueue, flush, flushOnShutdown, stats }
}
