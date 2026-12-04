import { ModuleProvider } from "@medusajs/framework/utils"
import { EVENT_LOG_MODULE } from "../../modules/event-log"
import { VictoriaLogsProvider } from "./service"

export { VictoriaLogsProvider }
export type { VictoriaLogsOptions } from "./service"

export default ModuleProvider(EVENT_LOG_MODULE, {
  services: [VictoriaLogsProvider],
})
