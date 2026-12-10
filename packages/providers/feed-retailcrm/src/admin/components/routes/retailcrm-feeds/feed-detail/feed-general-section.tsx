import { Folder, Pencil, Trash } from "@medusajs/icons"
import {
  Button,
  Container,
  Drawer,
  Heading,
  Input,
  Label,
  Prompt,
  Select,
  Switch,
  Text,
  toast,
  Tooltip,
  useToggleState,
  Badge,
  Hint,
} from "@medusajs/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate, useParams } from "react-router-dom"

import { Header } from "../../../common/header"
import { SectionRow } from "../../../common/section-row"
import {
  retailcrmFeedKey,
  retailcrmFeedsKey,
  useRetailcrmFeed,
} from "../../../../hooks/use-retailcrm-feed"
import { useDate } from "../../../../hooks/use-date"
import {
  feedsPath,
  fileExtension,
  fileNamePattern,
  scheduleIntervals,
} from "../../../../lib/constants"
import { sdk } from "../../../../lib/sdk"
import {
  getErrorMessage,
  getFeedUrl,
  getScheduleLabel,
} from "../../../../lib/utils"
import type {
  RetailcrmFeedInput,
  RetailcrmFeedLaunchResponse,
  RetailcrmFeedResponse,
} from "../../../../types"
import { FeedLink } from "../feed-link"

export const FeedGeneralSection = () => {
  const { t } = useTranslation("gorgo")
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { getFullDate, getRelativeDate } = useDate()
  const feed = useRetailcrmFeed(id)

  const [deleteFeedOpen, openDeleteFeed, closeDeleteFeed] = useToggleState()
  const [deleteFileOpen, openDeleteFile, closeDeleteFile] = useToggleState()
  const [editOpen, openEdit, closeEdit] = useToggleState()

  const [title, setTitle] = useState("")
  const [fileName, setFileName] = useState("")
  const [schedule, setSchedule] = useState("")
  const [isActive, setIsActive] = useState(false)

  useEffect(() => {
    if (feed) {
      setTitle(feed.title)
      setFileName(feed.file_name)
      setIsActive(feed.is_active)
      setSchedule(String(feed.schedule))
    }
  }, [feed])

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: retailcrmFeedKey(id) })
    queryClient.invalidateQueries({ queryKey: retailcrmFeedsKey })
  }

  const onError = (error: unknown) => {
    toast.error(t("feedRetailcrm.general.error"), {
      description: getErrorMessage(error),
    })
  }

  const { mutate: updateFeed, isPending: isUpdating } = useMutation({
    mutationFn: (body: RetailcrmFeedInput) =>
      sdk.client.fetch<RetailcrmFeedResponse>(`/admin/retailcrm-feeds/${id}`, {
        method: "POST",
        body,
      }),
    onSuccess: () => {
      refresh()
      closeEdit()
      toast.success(t("feedRetailcrm.general.success"), {
        description: t("feedRetailcrm.feeds.toasts.saved"),
      })
    },
    onError,
  })

  const { mutate: launchFeed, isPending: isLaunching } = useMutation({
    mutationFn: () =>
      sdk.client.fetch<RetailcrmFeedLaunchResponse>(
        `/admin/retailcrm-feeds/${id}/launch`,
        { method: "POST" }
      ),
    onSuccess: ({ result }) => {
      refresh()
      if (result.status === "generated") {
        toast.success(t("feedRetailcrm.general.success"), {
          description: t("feedRetailcrm.feeds.toasts.launched"),
        })
      } else if (result.status === "failed") {
        toast.error(t("feedRetailcrm.general.error"), {
          description: result.error,
        })
      } else {
        toast.warning(t("feedRetailcrm.general.warning"), {
          description: t("feedRetailcrm.feeds.toasts.launchBusy"),
        })
      }
    },
    onError,
  })

  const { mutate: deleteFile } = useMutation({
    mutationFn: () =>
      sdk.client.fetch<RetailcrmFeedResponse>(
        `/admin/retailcrm-feeds/${id}/delete-file`,
        { method: "POST" }
      ),
    onSuccess: () => {
      refresh()
      closeDeleteFile()
      toast.success(t("feedRetailcrm.general.success"), {
        description: t("feedRetailcrm.feeds.toasts.fileDeleted"),
      })
    },
    onError: (error) => {
      closeDeleteFile()
      onError(error)
    },
  })

  const { mutate: deleteFeed } = useMutation({
    mutationFn: () =>
      sdk.client.fetch(`/admin/retailcrm-feeds/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: retailcrmFeedKey(id) })
      queryClient.invalidateQueries({ queryKey: retailcrmFeedsKey })
      closeDeleteFeed()
      toast.success(t("feedRetailcrm.general.success"), {
        description: t("feedRetailcrm.feeds.toasts.deleted"),
      })
      navigate(feedsPath)
    },
    onError: (error) => {
      closeDeleteFeed()
      onError(error)
    },
  })

  const feedUrl = feed ? getFeedUrl(feed) : null
  const fileNameInvalid = fileName !== "" && !fileNamePattern.test(fileName)
  const canSave = title.trim() !== "" && fileNamePattern.test(fileName)

  const saveFeed = () =>
    updateFeed({
      title: title.trim(),
      file_name: fileName,
      is_active: isActive,
      schedule: Number(schedule),
    })

  return (
    <Container className="divide-y p-0">
      <Header
        title={t("feedRetailcrm.feeds.general.title")}
        status={{
          color: feed?.is_active ? "green" : "red",
          text: feed?.is_active
            ? t("feedRetailcrm.general.active")
            : t("feedRetailcrm.general.inactive"),
        }}
        actions={[
          {
            type: "button",
            props: {
              children: t("feedRetailcrm.actions.launchNow"),
              variant: "secondary",
              isLoading: isLaunching,
              disabled: !feed,
              onClick: () => launchFeed(),
            },
          },
          {
            type: "action-menu",
            props: {
              groups: [
                {
                  actions: [
                    {
                      icon: <Pencil />,
                      label: t("feedRetailcrm.actions.edit"),
                      onClick: openEdit,
                    },
                    {
                      icon: <Folder />,
                      label: t("feedRetailcrm.actions.deleteFile"),
                      disabled: !feed?.file_key,
                      onClick: openDeleteFile,
                    },
                    {
                      icon: <Trash />,
                      label: t("feedRetailcrm.actions.delete"),
                      onClick: openDeleteFeed,
                    },
                  ],
                },
              ],
            },
          },
        ]}
      />
      <SectionRow
        title={t("feedRetailcrm.feeds.fields.title")}
        value={feed?.title}
        className="break-all"
      />
      <SectionRow title={t("feedRetailcrm.feeds.fields.id")} value={feed?.id} />
      <SectionRow
        title={t("feedRetailcrm.feeds.fields.fileName")}
        value={feed ? `${feed.file_name}${fileExtension}` : null}
        className="break-all"
      />
      <SectionRow
        title={t("feedRetailcrm.feeds.fields.feedUrl")}
        value={
          feedUrl ? (
            <FeedLink url={feedUrl} />
          ) : (
            <Text size="small" leading="compact" className="text-ui-fg-muted">
              {t("feedRetailcrm.feeds.notGenerated")}
            </Text>
          )
        }
      />
      <SectionRow
        title={t("feedRetailcrm.feeds.fields.schedule")}
        value={
          feed ? (
            <Badge size="2xsmall">
              <Text size="small" leading="compact">
                {getScheduleLabel(feed.schedule, t)}
              </Text>
            </Badge>
          ) : null
        }
      />
      <SectionRow
        title={t("feedRetailcrm.feeds.fields.lastExport")}
        value={
          feed?.last_export_at ? (
            <Tooltip
              className="z-10"
              content={
                <span className="text-pretty">
                  {getFullDate({ date: feed.last_export_at, includeTime: true })}
                </span>
              }
            >
              <Text
                size="small"
                leading="compact"
                className="whitespace-pre-line text-pretty"
              >
                {getRelativeDate(feed.last_export_at)}
              </Text>
            </Tooltip>
          ) : null
        }
      />
      {feed?.last_error && (
        <SectionRow
          title={t("feedRetailcrm.feeds.fields.lastError")}
          value={
            <div className="flex min-w-0 flex-col gap-y-1">
              <Text
                size="small"
                leading="compact"
                className="text-ui-fg-error break-words"
              >
                {feed.last_error}
              </Text>
              {feed.last_error_at && (
                <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
                  {getFullDate({ date: feed.last_error_at, includeTime: true })}
                </Text>
              )}
            </div>
          }
        />
      )}

      <Drawer
        open={editOpen}
        onOpenChange={(open) => {
          if (!open) closeEdit()
        }}
      >
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title asChild>
              <Heading>{t("feedRetailcrm.feeds.edit.title")}</Heading>
            </Drawer.Title>
          </Drawer.Header>
          <Drawer.Body>
            <div className="flex flex-col gap-y-4">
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
                <Label size="small" htmlFor="feed-file-name-input">
                  {t("feedRetailcrm.feeds.fields.fileName")}
                </Label>
                <div className="relative">
                  <Input
                    className="pr-14"
                    id="feed-file-name-input"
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
                <Label size="small" htmlFor="schedule-selector">
                  {t("feedRetailcrm.feeds.fields.schedule")}
                </Label>
                <Select value={schedule} onValueChange={setSchedule}>
                  <Select.Trigger id="schedule-selector">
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
            </div>
          </Drawer.Body>
          <Drawer.Footer>
            <div className="flex items-center justify-end gap-x-2">
              <Drawer.Close asChild>
                <Button size="small" variant="secondary">
                  {t("feedRetailcrm.actions.cancel")}
                </Button>
              </Drawer.Close>
              <Button
                size="small"
                onClick={saveFeed}
                disabled={!canSave}
                isLoading={isUpdating}
              >
                {t("feedRetailcrm.actions.save")}
              </Button>
            </div>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>

      <Prompt
        open={deleteFeedOpen}
        onOpenChange={(open) => {
          if (!open) closeDeleteFeed()
        }}
      >
        <Prompt.Content>
          <Prompt.Header>
            <Prompt.Title>
              {t("feedRetailcrm.feeds.prompts.deleteFeed.title")}
            </Prompt.Title>
            <Prompt.Description>
              {t("feedRetailcrm.feeds.prompts.deleteFeed.description")}
            </Prompt.Description>
          </Prompt.Header>
          <Prompt.Footer>
            <Prompt.Cancel>{t("feedRetailcrm.actions.cancel")}</Prompt.Cancel>
            <Prompt.Action onClick={() => deleteFeed()}>
              {t("feedRetailcrm.actions.delete")}
            </Prompt.Action>
          </Prompt.Footer>
        </Prompt.Content>
      </Prompt>

      <Prompt
        open={deleteFileOpen}
        onOpenChange={(open) => {
          if (!open) closeDeleteFile()
        }}
      >
        <Prompt.Content>
          <Prompt.Header>
            <Prompt.Title>
              {t("feedRetailcrm.feeds.prompts.deleteFeedFile.title")}
            </Prompt.Title>
            <Prompt.Description>
              {t("feedRetailcrm.feeds.prompts.deleteFeedFile.description")}
            </Prompt.Description>
          </Prompt.Header>
          <Prompt.Footer>
            <Prompt.Cancel>{t("feedRetailcrm.actions.cancel")}</Prompt.Cancel>
            <Prompt.Action onClick={() => deleteFile()}>
              {t("feedRetailcrm.actions.deleteFile")}
            </Prompt.Action>
          </Prompt.Footer>
        </Prompt.Content>
      </Prompt>
    </Container>
  )
}
