import type { ExecArgs, MedusaContainer } from "@medusajs/framework/types"
import { getEventLogger } from "@gorgo/medusa-event-log"
import { medusaEvents } from "./demo/medusa"
import { expectFailure, mockBanks, tkassa, yookassa } from "./demo/payments"

/**
 * Fills the journal with every kind of writer, to look at it in Admin.
 *
 *   yarn demo [tkassa] [yookassa] [app] [medusa]
 *
 * Without arguments it runs all four. They write from this process, so the journal they fill is
 * the one the server reads only in VictoriaLogs (`VICTORIALOGS_URL` in .env).
 *
 * - **T-Kassa** (`integration:tkassa`): create, capture, refund, cancel, a signed and a forged
 *   webhook, a request T-Kassa refuses with 200.
 * - **YooKassa** (`integration:yookassa`, two instances): the same, plus a failed request and a
 *   webhook that does not match the payment's status.
 * - **Store code** (`app:demo`): two groups, one partial and one failed.
 * - **Medusa** (`medusa`): five real orders through Medusa's workflows, placed, paid, completed,
 *   refunded and canceled, written by the bridge of `events`.
 */

const BACKEND = process.env.DEMO_BACKEND_URL ?? "http://localhost:9000"
const ALL = ["tkassa", "yookassa", "app", "medusa"] as const

export default async function eventLogDemo({ container, args }: ExecArgs) {
  const picked = new Set(args?.length ? args : ALL)
  const banks = mockBanks()
  banks.listen({ onUnhandledRequest: "bypass" })
  try {
    if (picked.has("tkassa")) await step("T-Kassa", () => tkassa(container))
    if (picked.has("yookassa")) await step("YooKassa", () => yookassa(container))
    if (picked.has("app")) await step("Store code", () => storeCode(container))
    if (picked.has("medusa")) await step("Medusa", () => medusaEvents(container))
  } finally {
    banks.close()
    await container.resolve<{ flush(): Promise<void> }>("gorgoEventLog").flush()
  }
  console.log(`\nDone. Open ${BACKEND}/app/settings/event-log`)
}

async function step(name: string, work: () => Promise<unknown>) {
  process.stdout.write(`• ${name}… `)
  try {
    await work()
    console.log("ok")
  } catch (error) {
    console.log(`failed: ${(error as Error).message}`)
  }
}

/** Store code that groups its steps: one group ends partial, the other fails. */
async function storeCode(container: MedusaContainer) {
  const log = getEventLogger(container, { app: "demo", label: "Demo store code" })

  await log.group("loyalty.recalculate", async (l) => {
    await l.info("Recalculated 120 customers", { event: "loyalty.customers.recalculated", attributes: { customers: 120 } })
    await l.warn("3 customers have no email, skipped", { attributes: { skipped: 3 } })
  })

  await expectFailure(
    log.group("feed.export", async (l) => {
      await l.debug("Requesting the marketplace token")
      throw new Error("Marketplace API answered 503")
    })
  )
}
