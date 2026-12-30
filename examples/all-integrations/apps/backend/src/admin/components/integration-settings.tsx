import { Container } from "@medusajs/ui"
import { Link } from "react-router-dom"
import { readIntegrationSettingsSlot } from "../lib/integration-settings-slot"

/** The settings drawn by the Integration Module, or a link to its page when the slot is missing. */
export const IntegrationSettings = (props: { providerId: string; sectionIds?: string[] }) => {
  const slot = readIntegrationSettingsSlot()
  if (slot) return <slot.Component {...props} />
  return (
    <Container className="px-6 py-4">
      <Link className="txt-compact-small-plus text-ui-fg-interactive" to={`/settings/integrations/${props.providerId}`}>
        Open integration settings
      </Link>
    </Container>
  )
}
