export {}

declare module "@medusajs/admin-shared" {
  interface InjectionZoneRegistry {
    "gorgo.integration.cloudpayments": true,
    "gorgo.integration.cloudpayments.side": true
  }
}
