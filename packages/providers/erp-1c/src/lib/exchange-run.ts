import { asValue } from "@medusajs/framework/awilix"
import type { MedusaContainer } from "@medusajs/framework/types"
import { getEventLogger, packageInfo, type EventLogger, type EventRun } from "@gorgo/medusa-integration"
import { onecEvents, onecTranslations, type OnecEvents } from "./journal-events"
import { ProviderKeys } from "../types"

/**
 * The exchange as a run in the integration's journal: `exchange.started`, the events of its steps
 * and `exchange.finished` under one `run_id`.
 *
 * An exchange spans several requests and each request has its own container, so the run lives in
 * the session, keyed by the session cookie, and is put into the request's container for the time
 * of the request. `onecLog` takes it from there, in the workflow steps too, which get the same
 * container.
 *
 * A catalog exchange ends on `import`, since 1C sends no `success` after it; `success` closes
 * whatever is still open. An `import` with no open run (1C sends one per file) opens its own.
 */

const LOG_PREFIX = "[1C Integration]"

/** The package's name and version, for the journal. */
const PACKAGE = packageInfo(__dirname)

/** The current exchange in a request's container. Workflow steps see it there too. */
export const ONEC_EXCHANGE_RUN_KEY = "onecExchangeRun"

export type OnecExchangeType = "catalog" | "sale"

export type OnecExchangeRun = EventRun & {
  type: OnecExchangeType
  /** Where the data went: from 1C (`import`), to 1C (`export`). */
  directions: Set<"import" | "export">
}

export type OnecLog = EventLogger<OnecEvents>

/** Runs open in a session, by the session cookie. */
const exchangeRuns = new Map<string, OnecExchangeRun>()

export function currentExchangeRun(container: MedusaContainer): OnecExchangeRun | undefined {
  try {
    return container.resolve<OnecExchangeRun | undefined>(ONEC_EXCHANGE_RUN_KEY, { allowUnregistered: true }) ?? undefined
  } catch {
    return undefined
  }
}

/**
 * The exchange's log for this container, tied to the current exchange if there is one. `step` is
 * the protocol step, written to every event as `mode`.
 */
export function onecLog(container: MedusaContainer, step?: string): OnecLog {
  const log = getEventLogger(container, {
    integration: ProviderKeys.ONEC,
    events: onecEvents,
    translations: onecTranslations,
    package: PACKAGE,
    prefix: step ? `${LOG_PREFIX} ${step}:` : LOG_PREFIX,
    run: currentExchangeRun(container),
  })
  return step ? log.with({ mode: step }) : log
}

/** Puts the session's exchange into the request's container. Puts `undefined` when none is open. */
export function bindExchangeRun(scope: MedusaContainer, sessionId: string): OnecExchangeRun | undefined {
  const run = exchangeRuns.get(sessionId)
  scope.register(ONEC_EXCHANGE_RUN_KEY, asValue(run))
  return run
}

/**
 * Opens an exchange. One left open in this session is closed as failed first: 1C starts over
 * with `init` only when the last exchange broke off.
 */
export async function startExchangeRun(
  scope: MedusaContainer,
  sessionId: string,
  type: OnecExchangeType,
  step = "init"
): Promise<OnecExchangeRun> {
  if (bindExchangeRun(scope, sessionId)) {
    await finishExchangeRun(scope, sessionId, "failed", { reason: "interrupted" })
  }

  const started = await onecLog(scope, step).startRun("exchange", { type }, { message: `Exchange started (${type})` })
  // The very object the writer returned: it counts `problems` on it, and the session keeps it between requests.
  const run: OnecExchangeRun = Object.assign(started, { type, directions: new Set<"import" | "export">() })

  exchangeRuns.set(sessionId, run)
  scope.register(ONEC_EXCHANGE_RUN_KEY, asValue(run))

  return run
}

/**
 * Closes the session's exchange with `exchange.finished`. Without a status the writer decides by
 * the exchange's `warn` and `error` records: `partial` with them, `succeeded` without. Does nothing
 * when no exchange is open.
 */
export async function finishExchangeRun(
  scope: MedusaContainer,
  sessionId: string,
  status?: "succeeded" | "failed" | "partial",
  attributes: Record<string, unknown> = {}
): Promise<void> {
  const run = bindExchangeRun(scope, sessionId)

  if (!run) {
    return
  }

  const outcome = status ?? (run.problems > 0 ? "partial" : "succeeded")

  await onecLog(scope).finishRun(
    status,
    { type: run.type, directions: [...run.directions], ...attributes },
    { message: `Exchange finished: ${outcome}` }
  )

  exchangeRuns.delete(sessionId)
  scope.register(ONEC_EXCHANGE_RUN_KEY, asValue(undefined))
}

/** Marks where the exchange's data went. Goes into `exchange.finished`. */
export function markExchangeDirection(sessionId: string, direction: "import" | "export") {
  exchangeRuns.get(sessionId)?.directions.add(direction)
}
