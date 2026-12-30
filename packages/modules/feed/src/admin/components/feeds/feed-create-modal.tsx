import { Button, FocusModal, Heading, Input, Text, toast } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { useFeedMutation } from "../../hooks/use-feeds"
import { isFileNameValid } from "../../lib/feed-form"
import { providerLabel } from "../../lib/labels"
import { feedsPath } from "../../lib/paths"
import { sdk } from "../../lib/sdk"
import type { FeedProvider, FeedResponse } from "../../types"
import { ChoiceSelect } from "./choice-select"
import { Field } from "./field"
import { FileNameInput } from "./file-name-input"

export const FeedCreateModal = ({
  providers,
  onClose,
}: {
  /** Formats that keep their settings in the feed module. */
  providers: FeedProvider[]
  onClose: () => void
}) => {
  const { t } = useTranslation("gorgo")
  const navigate = useNavigate()
  const [providerId, setProviderId] = useState(
    providers.length === 1 ? providers[0].provider_id : ""
  )
  const [title, setTitle] = useState("")
  const [fileName, setFileName] = useState("")

  const { mutate, isPending } = useFeedMutation(
    () =>
      sdk.client.fetch<FeedResponse>("/admin/feeds", {
        method: "POST",
        body: { provider_id: providerId, title: title.trim(), file_name: fileName },
      }),
    ({ feed }) => {
      toast.success(t("feed.general.success"), { description: t("feed.toasts.created") })
      navigate(`${feedsPath}/${feed.id}`)
    }
  )

  const provider = providers.find(({ provider_id }) => provider_id === providerId)
  const fileNameInvalid = fileName !== "" && !isFileNameValid(fileName)
  const canSave = Boolean(provider) && title.trim() !== "" && isFileNameValid(fileName)

  return (
    <FocusModal open onOpenChange={(open) => !open && onClose()}>
      <FocusModal.Content>
        <FocusModal.Header />
        <FocusModal.Body className="flex flex-col items-center overflow-y-auto py-16">
          <div className="flex w-full max-w-lg flex-col gap-y-8">
            <div className="flex flex-col gap-y-1">
              <FocusModal.Title asChild>
                <Heading>{t("feed.create.title")}</Heading>
              </FocusModal.Title>
              <Text className="text-ui-fg-subtle">{t("feed.create.description")}</Text>
            </div>
            {providers.length > 1 && (
              <Field id="feed-provider" label={t("feed.fields.provider")}>
                <ChoiceSelect
                  id="feed-provider"
                  value={providerId}
                  placeholder={t("feed.placeholders.provider")}
                  choices={providers.map((item) => ({
                    value: item.provider_id,
                    label: providerLabel(item, providers, t),
                  }))}
                  onChange={setProviderId}
                />
              </Field>
            )}
            <Field id="feed-title" label={t("feed.fields.title")}>
              <Input
                id="feed-title"
                value={title}
                maxLength={255}
                onChange={(event) => setTitle(event.target.value)}
              />
            </Field>
            <Field
              id="feed-file-name"
              label={t("feed.fields.fileName")}
              hint={t("feed.hints.fileName")}
              invalid={fileNameInvalid}
            >
              <FileNameInput
                id="feed-file-name"
                value={fileName}
                extension={provider?.descriptor.file.extension ?? "xml"}
                invalid={fileNameInvalid}
                onChange={setFileName}
              />
            </Field>
          </div>
        </FocusModal.Body>
        <FocusModal.Footer>
          <FocusModal.Close asChild>
            <Button size="small" variant="secondary">
              {t("feed.actions.cancel")}
            </Button>
          </FocusModal.Close>
          <Button size="small" onClick={() => mutate()} disabled={!canSave} isLoading={isPending}>
            {t("feed.actions.create")}
          </Button>
        </FocusModal.Footer>
      </FocusModal.Content>
    </FocusModal>
  )
}
