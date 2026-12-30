import { INTEGRATION_MODULE } from "@gorgo/medusa-integration/modules/integration"
import { ModuleProvider } from "@medusajs/framework/utils"

import { RetailcrmFeedIntegrationProvider } from "./service"

export default ModuleProvider(INTEGRATION_MODULE, {
  services: [RetailcrmFeedIntegrationProvider],
})
