import { defineMiddlewares } from "@medusajs/framework"
import { adminEventLogRoutesMiddlewares } from "./admin/event-log/middlewares"

export default defineMiddlewares({
  routes: [...adminEventLogRoutesMiddlewares],
})
