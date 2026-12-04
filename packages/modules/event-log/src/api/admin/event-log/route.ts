import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { AdminLogListResponse } from "../../../types/http"
import { DEFAULT_LOG_LIMIT, eventLogService, readLogQuery, unavailableState } from "./_helpers"
import type { AdminGetEventLogParamsType } from "./validators"

/** The journal, newest first, filtered, a page at a time. Read-only. */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse<AdminLogListResponse>) => {
  const params = (req.validatedQuery ?? {}) as AdminGetEventLogParamsType
  const limit = params.limit ?? DEFAULT_LOG_LIMIT
  const service = eventLogService(req)
  const query = await readLogQuery(req, params)

  const storage = service.listStorages().find((s) => (params.storage ? s.id === params.storage : s.is_default))
  if (!storage?.readable) {
    res.json({ events: [], next: null, limit, count: null, state: "not_configured", storage: null })
    return
  }

  try {
    const { cursor: _cursor, limit: _limit, order: _order, offset: _offset, ...filter } = query
    // The total is a nicety: a storage that fails to count still serves the page.
    const [page, count] = await Promise.all([
      service.query(query, storage.id),
      service.count(filter, storage.id).catch(() => null),
    ])
    res.json({ events: page.events, next: page.next ?? null, limit, count, state: "ok", storage: storage.id })
  } catch (error) {
    const state = unavailableState(error)
    if (!state) throw error
    res.json({ events: [], next: null, limit, count: null, state, storage: storage.id })
  }
}
