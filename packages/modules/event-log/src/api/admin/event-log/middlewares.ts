import { MiddlewareRoute, validateAndTransformQuery } from "@medusajs/framework/http"
import { AdminGetEventLogEventParams, AdminGetEventLogParams } from "./validators"

// The journal is read from the storages, not through remote query: only `req.validatedQuery` is used.
// `as any` flattens a TS2589 (excessively deep instantiation) zod-4 types trigger in the generic.
const queryOnly = (schema: unknown) =>
  validateAndTransformQuery(schema as any, { isList: true, defaults: [], defaultLimit: 20 } as any)

export const adminEventLogRoutesMiddlewares: MiddlewareRoute[] = [
  { methods: ["GET"], matcher: "/admin/event-log", middlewares: [queryOnly(AdminGetEventLogParams)] },
  { methods: ["GET"], matcher: "/admin/event-log/histogram", middlewares: [queryOnly(AdminGetEventLogParams)] },
  // Event ids are ULIDs. A plain `:id` would also catch `/admin/event-log/stream` and refuse its filters.
  { methods: ["GET"], matcher: /^\/admin\/event-log\/[0-9A-HJKMNP-TV-Z]{26}\/?$/, middlewares: [queryOnly(AdminGetEventLogEventParams)] },
]
