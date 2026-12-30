import { Pencil } from "@medusajs/icons"
import { Container, toast, useToggleState } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import type { FeedOptionDef } from "../../../types/option"
import type { FeedDescriptor, FeedSection } from "../../../types/provider"
import { saveFeed, useFeedMutation } from "../../hooks/use-feeds"
import { useStoreEntities } from "../../hooks/use-store-entities"
import { effectiveValue, toFormValues, toSettings, visibleOptions } from "../../lib/settings-form"
import type { Feed } from "../../types"
import { Header } from "../common/header"
import { SectionRow } from "../common/section-row"
import { EditDrawer } from "./edit-drawer"
import { Field } from "./field"
import { SettingInput } from "./setting-input"

const SettingValue = ({ option, stored }: { option: FeedOptionDef; stored: unknown }) => {
  const { t } = useTranslation("gorgo")
  const entities = useStoreEntities()
  const value = effectiveValue(option, stored)

  if (option.type === "boolean") {
    return <>{t(value === true ? "feed.general.yes" : "feed.general.no")}</>
  }
  if (value === undefined || value === null || value === "") {
    return <>-</>
  }
  const text = String(value)
  if (option.type === "enum") {
    const label = (option.valueLabels as Record<string, string> | undefined)?.[text]
    return <>{label ? t(label) : text}</>
  }
  if (option.type === "entity") {
    return <>{entities[option.entity].find((choice) => choice.value === text)?.label ?? text}</>
  }
  return <>{text}</>
}

const SettingsDrawer = ({
  feed,
  descriptor,
  section,
  onClose,
}: {
  feed: Feed
  descriptor: FeedDescriptor
  section: FeedSection
  onClose: () => void
}) => {
  const { t } = useTranslation("gorgo")
  const { options } = descriptor
  // All settings, not only the section's: the API replaces them as a whole.
  const [form, setForm] = useState(() => toFormValues(options, feed.settings))

  const { mutate, isPending } = useFeedMutation(
    () => saveFeed(feed.id, { settings: toSettings(options, form) }),
    () => {
      onClose()
      toast.success(t("feed.general.success"), { description: t("feed.toasts.saved") })
    }
  )

  return (
    <EditDrawer
      title={t(section.title)}
      open
      onClose={onClose}
      onSave={() => mutate()}
      isSaving={isPending}
    >
      {visibleOptions(options, section.options, form).map((key) => (
        <Field
          key={key}
          id={`setting-${key}`}
          label={t(options[key].label)}
          hint={options[key].hint && t(options[key].hint)}
        >
          <SettingInput
            id={`setting-${key}`}
            option={options[key]}
            value={form[key]}
            onChange={(value) => setForm((current) => ({ ...current, [key]: value }))}
          />
        </Field>
      ))}
    </EditDrawer>
  )
}

/** One section of the settings a format declares in its descriptor. */
export const FeedSettingsSection = ({
  feed,
  descriptor,
  section,
}: {
  feed: Feed
  descriptor: FeedDescriptor
  section: FeedSection
}) => {
  const { t } = useTranslation("gorgo")
  const [editOpen, openEdit, closeEdit] = useToggleState()
  const { options } = descriptor
  const visible = visibleOptions(options, section.options, toFormValues(options, feed.settings))

  return (
    <Container className="divide-y p-0">
      <Header
        title={t(section.title)}
        actions={[
          {
            type: "action-menu",
            props: {
              groups: [
                {
                  actions: [
                    { icon: <Pencil />, label: t("feed.actions.edit"), onClick: openEdit },
                  ],
                },
              ],
            },
          },
        ]}
      />
      {visible.map((key) => (
        <SectionRow
          key={key}
          title={t(options[key].label)}
          value={
            <span className="txt-compact-small break-all">
              <SettingValue option={options[key]} stored={feed.settings?.[key]} />
            </span>
          }
        />
      ))}
      {editOpen && (
        <SettingsDrawer
          feed={feed}
          descriptor={descriptor}
          section={section}
          onClose={closeEdit}
        />
      )}
    </Container>
  )
}
