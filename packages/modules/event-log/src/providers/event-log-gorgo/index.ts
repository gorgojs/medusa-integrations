import { ModuleProvider } from "@medusajs/framework/utils"
import { EVENT_LOG_MODULE } from "../../modules/event-log"
import { GorgoEventLogProvider } from "./service"

export { GorgoEventLogProvider } from "./service"
export type { GorgoEventLogOptions } from "./service"

export default ModuleProvider(EVENT_LOG_MODULE, {
  services: [GorgoEventLogProvider],
})
