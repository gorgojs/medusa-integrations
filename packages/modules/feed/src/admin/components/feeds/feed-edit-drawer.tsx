import { Input, Label, Switch, Text, toast } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { FEED_SCHEDULES } from "../../../types/feed"
import { saveFeed, useFeedMutation } from "../../hooks/use-feeds"
import { canSaveFeed, changedFields, isFileNameValid, type FeedFields } from "../../lib/feed-form"
import { scheduleLabel } from "../../lib/labels"
import type { Feed } from "../../types"
import { ChoiceSelect } from "./choice-select"
import { EditDrawer } from "./edit-drawer"
import { Field } from "./field"
import { FileNameInput } from "./file-name-input"

/** The feed's own fields. A linked feed keeps only the title here. */
export const FeedEditDrawer = ({
  feed,
  extension,
  linked,
  onClose,
}: {
  feed: Feed
  extension: string
  linked: boolean
  onClose: () => void
}) => {
  const { t } = useTranslation("gorgo")
  const [form, setForm] = useState<FeedFields>(feed)
  const change = (fields: Partial<FeedFields>) => setForm((current) => ({ ...current, ...fields }))

  const { mutate, isPending } = useFeedMutation(
    () => saveFeed(feed.id, changedFields(feed, form)),
    () => {
      onClose()
      toast.success(t("feed.general.success"), { description: t("feed.toasts.saved") })
    }
  )

  const fileNameInvalid = form.file_name !== feed.file_name && !isFileNameValid(form.file_name)
  const schedules: readonly number[] = FEED_SCHEDULES

  return (
    <EditDrawer
      title={t("feed.edit.title")}
      open
      onClose={onClose}
      onSave={() => mutate()}
      canSave={canSaveFeed(feed, form)}
      isSaving={isPending}
    >
      <Field id="feed-title" label={t("feed.fields.title")}>
        <Input
          id="feed-title"
          value={form.title ?? ""}
          maxLength={255}
          onChange={(event) => change({ title: event.target.value })}
        />
      </Field>
      {!linked && (
        <>
          <Field
            id="feed-file-name"
            label={t("feed.fields.fileName")}
            hint={t("feed.hints.fileName")}
            invalid={fileNameInvalid}
          >
            <FileNameInput
              id="feed-file-name"
              value={form.file_name ?? ""}
              extension={extension}
              invalid={fileNameInvalid}
              onChange={(file_name) => change({ file_name })}
            />
          </Field>
          <Field
            id="feed-schedule"
            label={t("feed.fields.schedule")}
            hint={t("feed.hints.schedule")}
          >
            <ChoiceSelect
              id="feed-schedule"
              value={String(form.schedule)}
              choices={[...new Set([...schedules, feed.schedule])].map((minutes) => ({
                value: String(minutes),
                label: scheduleLabel(minutes, t),
              }))}
              onChange={(value) => change({ schedule: Number(value) })}
            />
          </Field>
          <div className="flex gap-x-4">
            <Switch
              id="feed-active"
              checked={form.is_active}
              onCheckedChange={(is_active) => change({ is_active })}
            />
            <div className="flex flex-col gap-y-1">
              <Label size="small" htmlFor="feed-active">
                {t("feed.general.active")}
              </Label>
              <Text size="small" className="text-ui-fg-muted">
                {t("feed.hints.active")}
              </Text>
            </div>
          </div>
        </>
      )}
    </EditDrawer>
  )
}
