import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Rss } from "@medusajs/icons"
import { Container, useToggleState } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import { SingleColumnLayout } from "../../../components/layout"
import {
  FeedCreateModal,
  FeedListTable,
} from "../../../components/routes/retailcrm-feeds/feed-list"

const RetailcrmFeedsPage = () => {
  const [stateModal, openModal, closeModal] = useToggleState()

  return (
    <SingleColumnLayout>
      <Container className="p-0">
        <FeedListTable stateModal={stateModal} openModal={openModal} />
        <FeedCreateModal stateModal={stateModal} closeModal={closeModal} />
      </Container>
    </SingleColumnLayout>
  )
}

const RetailcrmFeedsBreadcrumb = () => {
  const { t } = useTranslation("gorgo")
  return <>{t("feedRetailcrm.feeds.domain")}</>
}

export const config = defineRouteConfig({
  label: "feedRetailcrm.feeds.domain",
  translationNs: "gorgo",
  icon: Rss,
})

export const handle = {
  breadcrumb: () => <RetailcrmFeedsBreadcrumb />,
}

export default RetailcrmFeedsPage
