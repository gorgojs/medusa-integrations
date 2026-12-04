import { execSync } from "child_process"
import { mkdirSync, writeFileSync } from "fs"
import { cpus, totalmem } from "os"
import { join } from "path"

/** Where every load script puts its JSON report. Ignored by git, like the 1C stand's. */
export const RESULTS_DIR = join(__dirname, "../../.load-results")

/** p50, p95, p99, p99.9 and max of samples, in the samples' unit. */
export type Percentiles = { n: number; p50: number; p95: number; p99: number; p999: number; max: number }

export function percentiles(samples: ArrayLike<number>, n = samples.length): Percentiles {
  const sorted = Float64Array.from({ length: n }, (_, i) => samples[i]).sort()
  const at = (q: number) => (n ? sorted[Math.min(n - 1, Math.floor(q * n))] : 0)
  return { n, p50: at(0.5), p95: at(0.95), p99: at(0.99), p999: at(0.999), max: n ? sorted[n - 1] : 0 }
}

export function round(value: number, digits = 2): number {
  const k = 10 ** digits
  return Math.round(value * k) / k
}

export function mapValues<T extends Record<string, number>>(obj: T, fn: (v: number) => number): T {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fn(v)])) as T
}

export const mb = (bytes: number) => round(bytes / 1024 / 1024, 1)

export function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function commit(): string | undefined {
  try {
    const sha = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim()
    const dirty = execSync("git status --porcelain -- packages/sandbox/event-log packages/sandbox/event-logger", {
      stdio: ["ignore", "pipe", "ignore"],
    }).toString()
    return dirty.trim() ? `${sha}+dirty` : sha
  } catch {
    return undefined
  }
}

export function environment() {
  return {
    node: process.version,
    cpu: cpus()[0]?.model,
    cores: cpus().length,
    memory_gb: round(totalmem() / 1024 ** 3, 0),
    commit: commit(),
  }
}

/** Writes `<timestamp>-<name>.json` to `.load-results/` and returns its path. */
export function saveReport(name: string, report: unknown): string {
  mkdirSync(RESULTS_DIR, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  const path = join(RESULTS_DIR, `${stamp}-${name}.json`)
  writeFileSync(path, JSON.stringify({ name, at: new Date().toISOString(), environment: environment(), ...(report as object) }, null, 2))
  return path
}

/** `--key value` and `--flag` from argv. */
export function parseArgs(argv = process.argv.slice(2)): Record<string, string> {
  const args: Record<string, string> = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith("--")) continue
    const key = arg.slice(2)
    const next = argv[i + 1]
    if (next === undefined || next.startsWith("--")) args[key] = "true"
    else {
      args[key] = next
      i++
    }
  }
  return args
}

export function log(message: string) {
  // eslint-disable-next-line no-console
  console.error(`[${new Date().toISOString().slice(11, 19)}] ${message}`)
}
