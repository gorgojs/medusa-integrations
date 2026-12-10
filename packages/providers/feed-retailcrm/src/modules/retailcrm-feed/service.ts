import { MedusaService } from "@medusajs/framework/utils"
import { createTelemetryClient } from "@gorgo/telemetry"
import RetailcrmFeed from "./models/retailcrm-feed"

class RetailcrmFeedModuleService extends MedusaService({
  RetailcrmFeed,
}) {
  private static telemetry_ = createTelemetryClient({ packageDir: __dirname })

  constructor(...args: any[]) {
    super(...args)
    RetailcrmFeedModuleService.telemetry_.track("plugin.started")
  }
}

export default RetailcrmFeedModuleService
