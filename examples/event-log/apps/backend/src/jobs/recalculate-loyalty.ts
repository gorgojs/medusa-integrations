import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { getEventLogger } from "@gorgo/medusa-event-log"
import { loyaltyEvents, translations } from "../event-log/catalog"

/**
 * A nightly job written as a run, under the source `app:loyalty`.
 *
 * `group` opens the run with `loyalty.recalculate.started` and closes it with
 * `loyalty.recalculate.finished`: `succeeded`, `partial` when a warning was written inside, or
 * `failed` with the error when the job throws. In Admin every event of the run is one click away.
 */
export async function recalculateLoyalty(container: MedusaContainer) {
  const log = getEventLogger(container, { app: "loyalty", label: "Loyalty", events: loyaltyEvents, translations })
  const customerService = container.resolve(Modules.CUSTOMER)

  await log.group("loyalty.recalculate", async (run) => {
    const customers = await customerService.listCustomers({}, { select: ["id", "email"] })
    const skipped = customers.filter((customer) => !customer.email).length
    if (skipped) {
      await run.warn(`${skipped} customers have no email, skipped`, { attributes: { skipped } })
    }
    await run.event("loyalty.customers.recalculated", { customers: customers.length - skipped, skipped })
  })
}

export default async function recalculateLoyaltyJob(container: MedusaContainer) {
  // A failure is already in the journal as the run's `failed` finish, with the error.
  await recalculateLoyalty(container).catch(() => undefined)
}

export const config = {
  name: "recalculate-loyalty",
  schedule: "0 3 * * *",
}
