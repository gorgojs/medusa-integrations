import { InformationCircleSolid } from "@medusajs/icons"
import {
  Button,
  Container,
  FocusModal,
  Heading,
  Hint,
  Input,
  Label,
  Select,
  Switch,
  Text,
  toast,
  Tooltip,
} from "@medusajs/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { retailcrmFeedsKey } from "../../../../hooks/use-retailcrm-feed"
import {
  feedsPath,
  fileExtension,
  fileNamePattern,
  scheduleIntervals,
} from "../../../../lib/constants"
import { sdk } from "../../../../lib/sdk"
import { getErrorMessage, getScheduleLabel } from "../../../../lib/utils"
import type { RetailcrmFeedInput, RetailcrmFeedResponse } from "../../../../types"

const DEFAULT_SCHEDULE = scheduleIntervals[1]

export const FeedCreateModal = ({
  stateModal,
  closeModal,
}: {
  stateModal: boolean
  closeModal: () => void
}) => {
  const { t } = useTranslation("gorgo")
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [title, setTitle] = useState("")
  const [fileName, setFileName] = useState("")
  const [schedule, setSchedule] = useState<number>(DEFAULT_SCHEDULE)
  const [isActive, setIsActive] = useState(false)

  const fileNameInvalid = fileName !== "" && !fileNamePattern.test(fileName)
  const canSave = title.trim() !== "" && fileNamePattern.test(fileName)

  const { mutate, isPending } = useMutation({
    mutationFn: (body: RetailcrmFeedInput) =>
      sdk.client.fetch<RetailcrmFeedResponse>("/admin/retailcrm-feeds", {
        method: "POST",
        body,
      }),
    onSuccess: ({ retailcrm_feed }) => {
      queryClient.invalidateQueries({ queryKey: retailcrmFeedsKey })
      toast.success(t("feedRetailcrm.general.success"), {
        description: t("feedRetailcrm.feeds.toasts.created"),
      })
      setTitle("")
      setFileName("")
      setSchedule(DEFAULT_SCHEDULE)
      setIsActive(false)
      closeModal()
      navigate(`${feedsPath}/${retailcrm_feed.id}`)
    },
    onError: (error) => {
      toast.error(t("feedRetailcrm.general.error"), {
        description: getErrorMessage(error),
      })
    },
  })

  const saveFeed = () =>
    mutate({
      title: title.trim(),
      file_name: fileName,
      is_active: isActive,
      schedule,
    })

  return (
    <FocusModal
      open={stateModal}
      onOpenChange={(open) => {
        if (!open) closeModal()
      }}
    >
      <FocusModal.Content>
        <FocusModal.Header />

        <FocusModal.Body className="flex flex-col items-center py-16">
          <div className="flex w-full max-w-lg flex-col gap-y-8">
            <div className="flex flex-col gap-y-1">
              <Heading>{t("feedRetailcrm.feeds.create.title")}</Heading>
              <Text className="text-ui-fg-subtle">
                {t("feedRetailcrm.feeds.create.description")}
              </Text>
            </div>
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="title" size="small">
                {t("feedRetailcrm.feeds.fields.title")}
              </Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="file_name" size="small">
                {t("feedRetailcrm.feeds.fields.fileName")}
              </Label>
              <div className="relative">
                <Input
                  id="file_name"
                  className="pr-14"
                  aria-invalid={fileNameInvalid}
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                />
                <div className="absolute inset-y-0 right-0 z-10 flex w-12 items-center justify-center border-l">
                  <p className="font-medium font-sans txt-compact-small text-ui-fg-muted">
                    {fileExtension}
                  </p>
                </div>
              </div>
              {fileNameInvalid && (
                <Hint variant="error">
                  {t("feedRetailcrm.feeds.hints.fileName")}
                </Hint>
              )}
            </div>
            <div className="flex flex-col gap-y-2">
              <div className="flex items-center gap-1">
                <Label htmlFor="schedule_selector" size="small">
                  {t("feedRetailcrm.feeds.fields.schedule")}
                </Label>
                <Tooltip content={t("feedRetailcrm.feeds.tooltips.schedule")}>
                  <InformationCircleSolid className="text-ui-fg-subtle" />
                </Tooltip>
              </div>
              <Select
                onValueChange={(v) => setSchedule(Number(v))}
                value={String(schedule)}
              >
                <Select.Trigger id="schedule_selector">
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  {scheduleIntervals.map((value) => (
                    <Select.Item key={value} value={String(value)}>
                      {getScheduleLabel(value, t)}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="is-active-switch" size="small">
                {t("feedRetailcrm.feeds.activityContainer.title")}
              </Label>
              <Container>
                <div className="flex gap-x-4">
                  <Switch
                    id="is-active-switch"
                    checked={isActive}
                    onCheckedChange={setIsActive}
                  />
                  <div className="flex flex-col gap-y-1">
                    <Label size="small" htmlFor="is-active-switch">
                      {t("feedRetailcrm.general.active")}
                    </Label>
                    <Text size="small" className="text-ui-fg-muted">
                      {t("feedRetailcrm.feeds.activityContainer.subtitle")}
                    </Text>
                  </div>
                </div>
              </Container>
            </div>
          </div>
        </FocusModal.Body>

        <FocusModal.Footer>
          <FocusModal.Close asChild>
            <Button variant="secondary">
              {t("feedRetailcrm.actions.cancel")}
            </Button>
          </FocusModal.Close>
          <Button onClick={saveFeed} disabled={!canSave} isLoading={isPending}>
            {t("feedRetailcrm.actions.save")}
          </Button>
        </FocusModal.Footer>
      </FocusModal.Content>
    </FocusModal>
  )
}
