import { useIntegration } from "../../lib/integrations"
import { IntegrationSettingsSection } from "./settings-section"
import type { IntegrationSettingsSlotProps } from "../../lib/settings-slot"

/**
 * The settings of an integration for a page of another plugin. Renders nothing while loading and
 * for an integration that is not registered, so it never breaks the page around it.
 */
export const IntegrationSettings = ({ providerId, sectionIds }: IntegrationSettingsSlotProps) => {
  const { data } = useIntegration(providerId)
  const sections = data?.descriptor?.sections.filter(({ id }) => !sectionIds || sectionIds.includes(id))
  if (!sections?.length) return null

  return (
    <div className="flex w-full flex-col gap-y-3">
      {sections.map((section) => (
        <IntegrationSettingsSection
          key={section.id}
          providerId={providerId}
          section={section}
          record={data!.integration}
        />
      ))}
    </div>
  )
}
