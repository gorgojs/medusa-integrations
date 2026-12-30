import { Folder, Pencil, Trash } from "@medusajs/icons"
import { Alert, Container, Text, toast, useToggleState } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link, useNavigate } from "react-router-dom"

import { useFeedMutation } from "../../hooks/use-feeds"
import { feedNotice } from "../../lib/feed-notice"
import { providerLabel, scheduleLabel } from "../../lib/labels"
import { feedsPath, integrationPath } from "../../lib/paths"
import { sdk } from "../../lib/sdk"
import type { Feed, FeedLaunchResponse, FeedProvider } from "../../types"
import { DateText } from "../common/date-text"
import { Header } from "../common/header"
import { SectionRow } from "../common/section-row"
import { ConfirmPrompt } from "./confirm-prompt"
import { FeedEditDrawer } from "./feed-edit-drawer"
import { FeedLink } from "./feed-link"
import { feedStatus } from "./feed-status"

const Notice = ({ feed, provider }: { feed: Feed; provider?: FeedProvider }) => {
  const { t } = useTranslation("gorgo")
  const options = provider?.descriptor.options ?? {}
  const notice = feedNotice(feed, options)
  switch (notice?.type) {
    case "not_connected":
      return <Alert variant="warning">{t("feed.details.notConnectedHint")}</Alert>
    case "linked":
      return (
        <Alert variant="info">
          {t("feed.details.linked")}{" "}
          <Link className="text-ui-fg-interactive" to={integrationPath(notice.integration_id)}>
            {t("feed.actions.openIntegration")}
          </Link>
        </Alert>
      )
    case "missing":
      return (
        <Alert variant="warning">
          {t("feed.details.missing")}
          <Text size="small">
            {notice.options.map((key) => t(options[key].label)).join(", ")}
          </Text>
        </Alert>
      )
    case "inactive":
      return <Alert variant="warning">{t("feed.details.inactiveHint")}</Alert>
    default:
      return null
  }
}

export const FeedGeneralSection = ({
  feed,
  providers,
}: {
  feed: Feed
  providers: FeedProvider[]
}) => {
  const { t } = useTranslation("gorgo")
  const navigate = useNavigate()
  const [editOpen, openEdit, closeEdit] = useToggleState()
  const [deleteOpen, openDelete, closeDelete] = useToggleState()
  const [deleteFileOpen, openDeleteFile, closeDeleteFile] = useToggleState()

  const provider = providers.find(({ provider_id }) => provider_id === feed.provider_id)
  const linked = feed.provider_connected && Boolean(feed.integration_id)
  const extension = provider?.descriptor.file.extension ?? "xml"
  const status = feedStatus(feed)
  const success = (key: string) =>
    toast.success(t("feed.general.success"), { description: t(key) })

  const { mutate: launch, isPending: isLaunching } = useFeedMutation(
    () =>
      sdk.client.fetch<FeedLaunchResponse>(`/admin/feeds/${feed.id}/launch`, { method: "POST" }),
    ({ result }) => {
      if (result.status === "generated") {
        success("feed.toasts.launched")
      } else if (result.status === "failed") {
        toast.error(t("feed.general.error"), { description: result.error })
      } else {
        toast.warning(t("feed.general.warning"), { description: t("feed.toasts.launchBusy") })
      }
    }
  )
  const { mutate: deleteFile } = useFeedMutation(
    () => sdk.client.fetch(`/admin/feeds/${feed.id}/delete-file`, { method: "POST" }),
    () => success("feed.toasts.fileDeleted")
  )
  const { mutate: deleteFeed } = useFeedMutation(
    () => sdk.client.fetch(`/admin/feeds/${feed.id}`, { method: "DELETE" }),
    () => {
      success("feed.toasts.deleted")
      navigate(feedsPath)
    }
  )

  return (
    <Container className="divide-y p-0">
      <Header
        title={feed.title || t("feed.details.title")}
        status={{ color: status.color, text: t(status.label) }}
        actions={[
          {
            type: "button",
            props: {
              children: t("feed.actions.launchNow"),
              variant: "secondary",
              isLoading: isLaunching,
              disabled: !feed.provider_connected,
              onClick: () => launch(),
            },
          },
          {
            type: "action-menu",
            props: {
              groups: [
                {
                  actions: [
                    { icon: <Pencil />, label: t("feed.actions.edit"), onClick: openEdit },
                    {
                      icon: <Folder />,
                      label: t("feed.actions.deleteFile"),
                      disabled: !feed.file_key,
                      onClick: openDeleteFile,
                    },
                    {
                      icon: <Trash />,
                      label: t("feed.actions.delete"),
                      disabled: linked,
                      onClick: openDelete,
                    },
                  ],
                },
              ],
            },
          },
        ]}
      />
      <div className="empty:hidden px-6 py-4">
        <Notice feed={feed} provider={provider} />
      </div>
      <SectionRow
        title={t("feed.fields.provider")}
        value={provider ? providerLabel(provider, providers, t) : feed.provider_id}
      />
      <SectionRow title={t("feed.fields.id")} value={feed.id} className="break-all" />
      <SectionRow
        title={t("feed.fields.fileName")}
        value={feed.file_name && `${feed.file_name}.${extension}`}
        className="break-all"
      />
      <SectionRow
        title={t("feed.fields.link")}
        value={
          feed.public_path ? (
            <FeedLink path={feed.public_path} />
          ) : (
            t("feed.details.notGenerated")
          )
        }
      />
      <SectionRow title={t("feed.fields.schedule")} value={scheduleLabel(feed.schedule, t)} />
      <SectionRow
        title={t("feed.fields.lastExport")}
        value={<DateText date={feed.last_export_at} />}
      />
      {feed.last_error && (
        <SectionRow
          title={t("feed.fields.lastError")}
          value={
            <div className="flex min-w-0 flex-col gap-y-1">
              <Text size="small" leading="compact" className="text-ui-fg-error break-words">
                {feed.last_error}
              </Text>
              <DateText date={feed.last_error_at} />
            </div>
          }
        />
      )}

      {editOpen && (
        <FeedEditDrawer feed={feed} extension={extension} linked={linked} onClose={closeEdit} />
      )}
      <ConfirmPrompt
        open={deleteOpen}
        onClose={closeDelete}
        description={t("feed.prompts.deleteFeed")}
        action={t("feed.actions.delete")}
        onConfirm={() => deleteFeed()}
      />
      <ConfirmPrompt
        open={deleteFileOpen}
        onClose={closeDeleteFile}
        description={t("feed.prompts.deleteFile")}
        action={t("feed.actions.deleteFile")}
        onConfirm={() => deleteFile()}
      />
    </Container>
  )
}
