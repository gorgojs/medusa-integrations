import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { recordMatches } from "../../../../lib/record-matches"
import { recordToEvent } from "../../../../modules/event-log/utils"
import { eventLogService, readLogQuery } from "../_helpers"
import { AdminGetEventLogParams } from "../validators"

/** Keeps proxies from closing a quiet stream. */
export const HEARTBEAT_MS = 25_000

/**
 * New events as Server-Sent Events, the moment they are written and before any storage has them, so
 * Admin shows them without polling. Takes the filters of `GET /admin/event-log`; `cursor` and `limit` are
 * ignored. Sends `ready` once listening, then one `log` per matching event, its data a `LogEvent`.
 * Only the events of the process that serves the stream.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  // Validated here: the `/admin/event-log/:id` middleware is a strict schema that would refuse the filters.
  const parsed = AdminGetEventLogParams.safeParse(req.query ?? {})
  if (!parsed.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.error.message)
  const { cursor: _cursor, limit: _limit, order: _order, offset: _offset, ...filter } = await readLogQuery(req, parsed.data)

  const pending: string[] = []
  let open = false
  const send = (chunk: string) => {
    if (!open) return void pending.push(chunk)
    res.write(chunk)
    // The compression middleware buffers until flushed.
    ;(res as unknown as { flush?: () => void }).flush?.()
  }

  const service = eventLogService(req)
  // The storage this view reads, for events written to one storage only (the test event).
  const viewed = parsed.data.storage ?? service.listStorages().find((s) => s.is_default)?.id
  const unsubscribe = service.subscribe((record, storageId) => {
    if (storageId && storageId !== viewed) return
    if (recordMatches(record, filter)) send(`event: log\ndata: ${JSON.stringify(recordToEvent(record))}\n\n`)
  })
  if (!unsubscribe) {
    res.status(503).json({ type: "unavailable", message: "Too many open journal streams" })
    return
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  })
  open = true
  send("event: ready\ndata: {}\n\n")
  for (const chunk of pending.splice(0)) send(chunk)

  const heartbeat = setInterval(() => send(": ping\n\n"), HEARTBEAT_MS)
  heartbeat.unref?.()
  req.on("close", () => {
    clearInterval(heartbeat)
    unsubscribe()
  })
}
