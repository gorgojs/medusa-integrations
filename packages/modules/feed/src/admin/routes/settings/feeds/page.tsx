import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Rss } from "@medusajs/icons"
import { Container, useToggleState } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import { FeedCreateModal } from "../../../components/feeds/feed-create-modal"
import { FeedListTable } from "../../../components/feeds/feed-list-table"
import { ProviderNotices } from "../../../components/feeds/provider-notices"
import { useFeedProviders } from "../../../hooks/use-feeds"

const FeedsPage = () => {
  const [createOpen, openCreate, closeCreate] = useToggleState()
  const providers = useFeedProviders()
  const own = providers?.filter(({ integration_id }) => !integration_id) ?? []

  return (
    <div className="flex flex-col gap-y-3">
      {providers && <ProviderNotices providers={providers} />}
      <Container className="p-0">
        <FeedListTable
          providers={providers ?? []}
          onCreate={own.length ? openCreate : undefined}
        />
      </Container>
      {createOpen && <FeedCreateModal providers={own} onClose={closeCreate} />}
    </div>
  )
}

const FeedsBreadcrumb = () => {
  const { t } = useTranslation("gorgo")
  return <>{t("feed.list.title")}</>
}

export const config = defineRouteConfig({
  label: "feed.list.title",
  translationNs: "gorgo",
  icon: Rss,
})

export const handle = {
  breadcrumb: () => <FeedsBreadcrumb />,
}

export default FeedsPage
