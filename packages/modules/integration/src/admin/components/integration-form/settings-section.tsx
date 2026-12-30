import { Container, DropdownMenu, Heading, IconButton } from "@medusajs/ui"
import { EllipsisHorizontal, PencilSquare } from "@medusajs/icons"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { SectionRow } from "../section-row"
import { EditSectionDrawer } from "./edit-section-drawer"
import { IntegrationFieldValue } from "./field-value"
import { isFieldVisible } from "./visibility"
import type { MaskedIntegration, UiSection } from "../../../types"

/** One descriptor section: its current values and the drawer that edits them. */
export const IntegrationSettingsSection = ({
  providerId,
  section,
  record,
}: {
  providerId: string
  section: UiSection
  /** `null` until the integration is configured: the section then shows the defaults. */
  record: MaskedIntegration | null
}) => {
  const { t } = useTranslation("gorgo")
  const [editing, setEditing] = useState(false)
  const values = record?.values ?? {}
  // Per field, so only the secrets that are set render as "configured".
  const configuredSecrets = record?.configured_secrets ?? []

  return (
    <>
      <Container className="divide-y p-0">
        <div className="flex items-center justify-between px-6 py-4">
          <Heading level="h2">{t(section.title)}</Heading>
          <DropdownMenu>
            <DropdownMenu.Trigger asChild>
              <IconButton size="small" variant="transparent">
                <EllipsisHorizontal />
              </IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content>
              <DropdownMenu.Item className="gap-x-2" onClick={() => setEditing(true)}>
                <PencilSquare className="text-ui-fg-subtle" />
                {t("integration.actions.edit")}
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu>
        </div>
        {section.fields
          .filter((field) => isFieldVisible(field, values))
          .map((field) => (
            <SectionRow key={field.name} label={t(field.label)}>
              <IntegrationFieldValue
                field={field}
                value={values[field.name] ?? field.default}
                secretConfigured={configuredSecrets.includes(field.name)}
              />
            </SectionRow>
          ))}
      </Container>

      {editing && (
        <EditSectionDrawer
          open
          onOpenChange={(open) => !open && setEditing(false)}
          providerId={providerId}
          section={section}
          values={values}
          configuredSecrets={configuredSecrets}
        />
      )}
    </>
  )
}
