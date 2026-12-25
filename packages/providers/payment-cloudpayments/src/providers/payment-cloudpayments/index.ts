import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import { CloudPaymentsProviderService } from "./services"

const services = [CloudPaymentsProviderService]

export default ModuleProvider(Modules.PAYMENT, {
  services,
})
