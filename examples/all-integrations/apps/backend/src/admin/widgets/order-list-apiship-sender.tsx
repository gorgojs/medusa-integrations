import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { IntegrationSettings } from "../components/integration-settings"

/** One section of the ApiShip settings under the orders table. */
const OrderListApishipSender = () => (
  <IntegrationSettings providerId="int_apiship_apiship-1" sectionIds={["sender"]} />
)

export const config = defineWidgetConfig({
  zone: "order.list",
})

export default OrderListApishipSender
