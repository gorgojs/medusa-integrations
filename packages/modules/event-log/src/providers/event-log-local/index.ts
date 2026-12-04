import { ModuleProvider } from "@medusajs/framework/utils"
import { EVENT_LOG_MODULE } from "../../modules/event-log"
import { LocalEventLogProvider } from "./service"

export { LocalEventLogProvider }
export type { LocalEventLogOptions } from "./service"

export default ModuleProvider(EVENT_LOG_MODULE, {
  services: [LocalEventLogProvider],
})
