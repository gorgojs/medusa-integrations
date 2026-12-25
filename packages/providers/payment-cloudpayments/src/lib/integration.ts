import type { MedusaContainer } from "@medusajs/framework/types"
import { INTEGRATION_MODULE, IntegrationModuleService } from "@gorgo/medusa-integration"
import { ProviderKeys } from "../types"
import type { CloudPaymentsOptions } from "../types/options"
import { NotificationRequest, SignatureCheck, verifyNotification } from "../utils/signature"

/** The instance id the integration module gives a registration declared without an `id`. */
const DEFAULT_INSTANCE_ID = "default"

export type CloudPaymentsInstance = {
  /** The integration registration `id`, `default` for one declared without it. */
  instanceId: string
  options: CloudPaymentsOptions
}

/** Whether two instance ids name the same registration: `null` and `default` are one instance. */
export function sameInstance(a: string | null | undefined, b: string | null | undefined): boolean {
  return (a || DEFAULT_INSTANCE_ID) === (b || DEFAULT_INSTANCE_ID)
}

function usable(instanceId: string, options: CloudPaymentsOptions | undefined): CloudPaymentsInstance | null {
  // An instance with an empty API Secret would accept an HMAC computed with an empty key (К3).
  if (!options?.apiSecret) {
    return null
  }
  return { instanceId, options }
}

/**
 * Every enabled, fully configured CloudPayments instance. A disabled or half-configured one is
 * invisible here, as in the payment provider, so a notification signed with its secret is refused.
 */
export async function listCloudPaymentsInstances(container: MedusaContainer): Promise<CloudPaymentsInstance[]> {
  const service: IntegrationModuleService = container.resolve(INTEGRATION_MODULE)
  const registrations = service.listUiDescriptors().filter((d) => d.identifier === ProviderKeys.CLOUDPAYMENTS)
  const instances: CloudPaymentsInstance[] = []
  for (const { instanceId } of registrations) {
    const resolved = await service.getResolvedOptions(ProviderKeys.CLOUDPAYMENTS, instanceId)
    const instance = usable(instanceId, resolved?.options as CloudPaymentsOptions | undefined)
    if (instance) {
      instances.push(instance)
    }
  }
  return instances
}

/**
 * The instance whose API Secret signed the notification. CloudPayments has no separate notification
 * secret: each site signs with its own API Secret, so the signature also says which site sent it.
 */
export function findInstanceBySignature(
  instances: CloudPaymentsInstance[],
  request: NotificationRequest
): { instance: CloudPaymentsInstance; matched: SignatureCheck["matched"] } | null {
  for (const instance of instances) {
    const check = verifyNotification(request, instance.options.apiSecret)
    if (check.valid) {
      return { instance, matched: check.matched }
    }
  }
  return null
}

/** One instance by the id a payment session stored, or `null` when it is disabled or incomplete. */
export async function resolveCloudPaymentsInstance(
  container: MedusaContainer,
  instanceId: string | null | undefined
): Promise<CloudPaymentsInstance | null> {
  const service: IntegrationModuleService = container.resolve(INTEGRATION_MODULE)
  const id = instanceId || DEFAULT_INSTANCE_ID
  const resolved = await service.getResolvedOptions(ProviderKeys.CLOUDPAYMENTS, id)
  return usable(id, resolved?.options as CloudPaymentsOptions | undefined)
}
