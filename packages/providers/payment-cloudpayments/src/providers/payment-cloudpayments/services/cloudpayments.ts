import CloudPaymentsBase from "../core/cloudpayments-base"
import { ProviderKeys } from "../../../types"

class CloudPaymentsProviderService extends CloudPaymentsBase {
  static identifier = ProviderKeys.CLOUDPAYMENTS
}

export default CloudPaymentsProviderService
