/**
 * Records shaped like a real store's journal, for seeding a storage: a 1C exchange in long runs, two
 * YooKassa instances, T-Kassa as a plain plugin, and the store's own orders. Deterministic for a
 * given seed, in time order.
 */
import { ulid } from "@gorgo/event-logger"
import EventLogProviderService from "../../src/modules/event-log/services/event-log-provider"
import type { LogEventInput, LogLevel, LogRecord } from "../../src/types"

/** mulberry32: fast, seeded, good enough to spread records. */
export function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Run length of a 1C exchange, in events. */
export const RUN_EVENTS = 2000

/**
 * Values the queries look for. `rareText` is in one 1C warning of 500, `rareSku` in one event only (random SKUs stay below it).
 */
export const PROBE = {
  source: "integration:1c",
  instance: "yk_2",
  event: "exchange.product.skipped",
  facet: { key: "reason", value: "no_price" },
  amountAbove: 90_000,
  rareText: "warehouse 77",
  rareSku: "SKU-0424242",
}

type Shape = Omit<LogEventInput, "time">

const toRecord = (() => {
  const service = new EventLogProviderService([])
  return (input: LogEventInput) => service.toRecord(input)!
})()

/**
 * Yields `total` records spread evenly over `[from, to)`, oldest first. Every `RUN_EVENTS` 1C events
 * form one run from `exchange.started` to `exchange.finished`.
 */
export function* generateRecords(total: number, from: number, to: number, seed = 1): Generator<LogRecord> {
  const rnd = random(seed)
  const step = (to - from) / total
  let run: { id: string; started: number; left: number; problems: number } | null = null
  let i = 0
  let rareSkuDone = false
  let warns = 0

  const level = (): LogLevel => {
    const r = rnd()
    return r < 0.85 ? "info" : r < 0.95 ? "warn" : r < 0.99 ? "error" : "debug"
  }

  const oneC = (time: number): Shape => {
    if (!run) {
      run = { id: `run_${ulid(time)}`, started: time, left: RUN_EVENTS - 2, problems: 0 }
      return { name: "exchange.started", source: "integration:1c", instanceId: "int_1c", runId: run.id, message: "exchange.started", attributes: { mode: "import", type: "catalog" } }
    }
    if (run.left <= 0) {
      const done = run
      run = null
      const status = done.problems ? "partial" : "succeeded"
      return {
        name: "exchange.finished",
        source: "integration:1c",
        level: done.problems ? "warn" : "info",
        instanceId: "int_1c",
        runId: done.id,
        status,
        durationMs: time - done.started,
        message: `exchange.finished: ${status}`,
        attributes: { problems: done.problems, products: RUN_EVENTS - 2 },
      }
    }
    run.left -= 1
    const sku = !rareSkuDone && i >= total / 2 ? ((rareSkuDone = true), PROBE.rareSku) : `SKU-${String(Math.floor(rnd() * 199_999)).padStart(7, "0")}`
    const lvl = level()
    if (lvl === "warn" || lvl === "error") run.problems += 1
    if (lvl === "warn") {
      const reason = rnd() < 0.6 ? "no_price" : "no_stock"
      warns += 1
      const rare = warns % 500 === 0 ? ` in ${PROBE.rareText}` : ""
      return { name: "exchange.product.skipped", source: "integration:1c", level: lvl, instanceId: "int_1c", runId: run.id, message: `Product ${sku} skipped: ${reason}${rare}`, attributes: { sku, reason } }
    }
    if (lvl === "error") {
      return { name: "exchange.product.failed", source: "integration:1c", level: lvl, instanceId: "int_1c", runId: run.id, message: `Product ${sku} failed: duplicate key value violates unique constraint`, attributes: { sku, error: "unique_violation" } }
    }
    return {
      name: "exchange.product.imported",
      source: "integration:1c",
      level: lvl,
      instanceId: "int_1c",
      runId: run.id,
      message: `Product ${sku} imported`,
      attributes: { sku, product_id: `prod_${sku}`, variants: 1 + Math.floor(rnd() * 5), price: Math.floor(rnd() * 100_000) },
    }
  }

  const payment = (source: string, instanceId: string | null): Shape => {
    const lvl = level()
    const amount = Math.floor(rnd() * 100_000)
    const payment_id = `pay_${Math.floor(rnd() * 1e9).toString(36)}`
    if (lvl === "error") return { name: "payment.failed", source, level: lvl, instanceId, message: `Payment ${payment_id} failed: card declined`, attributes: { payment_id, amount, currency: "RUB", reason: "card_declined" } }
    const name = rnd() < 0.5 ? "payment.created" : "payment.succeeded"
    return { name, source, level: lvl === "warn" ? "warn" : "info", instanceId, message: `Payment ${payment_id} ${name.split(".")[1]} for ${amount} RUB`, attributes: { payment_id, amount, currency: "RUB" } }
  }

  const order = (): Shape => {
    const items = 1 + Math.floor(rnd() * 4)
    const id = Math.floor(rnd() * 1e6)
    return { name: "order.placed", source: "app:orders", level: "info", message: `Order #${id} placed`, attributes: { order_id: `order_${id}`, display_id: String(id), total: items * 1990, currency: "EUR", items } }
  }

  for (; i < total; i++) {
    const time = Math.floor(from + i * step)
    const r = rnd()
    // A run in progress takes its events in a row, as an exchange does.
    const shape =
      run && r < 0.9
        ? oneC(time)
        : r < 0.7
          ? oneC(time)
          : r < 0.78
            ? payment("integration:yookassa", "yk_1")
            : r < 0.85
              ? payment("integration:yookassa", PROBE.instance)
              : r < 0.92
                ? payment("plugin:@gorgo/medusa-payment-tkassa", null)
                : order()
    yield toRecord({ ...shape, time })
  }
}
