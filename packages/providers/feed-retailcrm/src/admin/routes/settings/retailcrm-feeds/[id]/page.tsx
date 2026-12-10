import type { LoaderFunctionArgs, UIMatch } from "react-router-dom"

import { TwoColumnLayout } from "../../../../components/layout"
import {
  FeedGeneralSection,
  FeedSettingsSection,
} from "../../../../components/routes/retailcrm-feeds/feed-detail"
import { sdk } from "../../../../lib/sdk"
import type { RetailcrmFeedResponse } from "../../../../types"

const RetailcrmFeedDetailsPage = () => (
  <TwoColumnLayout
    firstCol={<FeedGeneralSection />}
    secondCol={<FeedSettingsSection />}
  />
)

const Breadcrumb = (props: UIMatch<RetailcrmFeedResponse>) => {
  // React Router v7 deprecates `UIMatch.data` in favour of `loaderData`; v6 only has `data`
  const feed = (props.loaderData ?? props.data)?.retailcrm_feed
  if (!feed) {
    return null
  }

  return <span>{feed.title}</span>
}

export const loader = async ({ params }: LoaderFunctionArgs) =>
  sdk.client.fetch<RetailcrmFeedResponse>(
    `/admin/retailcrm-feeds/${params.id}`
  )

export const handle = {
  breadcrumb: (match: UIMatch<RetailcrmFeedResponse>) => (
    <Breadcrumb {...match} />
  ),
}

export default RetailcrmFeedDetailsPage
