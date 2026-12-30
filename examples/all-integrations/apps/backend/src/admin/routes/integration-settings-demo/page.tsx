import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Heading, Text } from "@medusajs/ui"
import type { ReactNode } from "react"
import { IntegrationSettings } from "../../components/integration-settings"

const Example = ({ title, hint, children }: { title: string; hint: string; children: ReactNode }) => (
  <div className="flex flex-col gap-y-3">
    <div className="px-1">
      <Heading level="h2">{title}</Heading>
      <Text size="small" className="text-ui-fg-subtle">
        {hint}
      </Text>
    </div>
    {children}
  </div>
)

/** The settings of integrations on a page the Integration Module knows nothing about. */
const IntegrationSettingsDemoPage = () => (
  <div className="flex flex-col gap-y-8">
    <Example title="All sections" hint="ApiShip, no sectionIds">
      <IntegrationSettings providerId="int_apiship_apiship-1" />
    </Example>
    <Example title="Chosen sections" hint='ApiShip, sectionIds={["credentials", "payment_and_tax"]}'>
      <IntegrationSettings providerId="int_apiship_apiship-1" sectionIds={["credentials", "payment_and_tax"]} />
    </Example>
    <Example title="Unknown integration" hint="Nothing is drawn below, and the page keeps working">
      <IntegrationSettings providerId="int_unknown" />
    </Example>
  </div>
)

export const config = defineRouteConfig({
  label: "Integration settings demo",
})

export default IntegrationSettingsDemoPage
