export const KEYS = {
  "cloudpayments-1": { publicId: "pk_test_site_one", apiSecret: "secret-of-site-one" },
  "cloudpayments-2": { publicId: "pk_test_site_two", apiSecret: "secret-of-site-two" },
} as const

export type InstanceId = keyof typeof KEYS

/**
 * Seed a complete, enabled CloudPayments instance directly via the integration module's service
 * (real DB + encryption), bypassing the Admin HTTP routes, as the other payment suites do. Every
 * payment method and notification route resolves its options from this row at call time.
 */
export async function seedCloudPaymentsIntegration(
  container: any,
  overrides: Record<string, unknown> = {},
  instanceId: InstanceId = "cloudpayments-1"
) {
  const providerId = `int_cloudpayments_${instanceId}`
  const svc = container.resolve("integration")
  const descriptor = svc.getProviderDescriptor(providerId)
  const values = {
    ...KEYS[instanceId],
    capture: true,
    useReceipt: false,
    ...overrides,
  }
  const options = svc.encryptForStorage(descriptor, values)
  await svc.createIntegrations({ provider_id: providerId, category: "payment", options, is_enabled: true })
  svc.clearOptionsCache()
}

/** The receipt settings of a merchant on the general taxation system. */
export const RECEIPT_SETTINGS = {
  useReceipt: true,
  taxation: "osn",
  taxItemDefault: "10",
  taxShippingDefault: "5",
}
