import { useParams, type LoaderFunctionArgs, type UIMatch } from "react-router-dom"

import { FeedGeneralSection } from "../../../../components/feeds/feed-general-section"
import { FeedSettingsSection } from "../../../../components/feeds/feed-settings-section"
import { TwoColumnLayout } from "../../../../components/layout"
import { useFeed, useFeedProviders } from "../../../../hooks/use-feeds"
import { sdk } from "../../../../lib/sdk"
import type { FeedResponse } from "../../../../types"

const FeedPage = () => {
  const { id } = useParams()
  const feed = useFeed(id!)
  const providers = useFeedProviders()
  if (!feed || !providers) {
    return null
  }

  // The settings of a linked feed are in Integrations, and nothing describes those of an orphan.
  const editable = feed.provider_connected && !feed.integration_id
  const descriptor = editable
    ? providers.find(({ provider_id }) => provider_id === feed.provider_id)?.descriptor
    : undefined
  const sections = (column: "main" | "side") =>
    descriptor?.sections
      .filter((section) => (section.column ?? "main") === column)
      .map((section) => (
        <FeedSettingsSection
          key={section.id}
          feed={feed}
          descriptor={descriptor}
          section={section}
        />
      ))

  return (
    <TwoColumnLayout
      firstCol={
        <>
          <FeedGeneralSection feed={feed} providers={providers} />
          {sections("main")}
        </>
      }
      secondCol={sections("side")}
    />
  )
}

const Breadcrumb = (props: UIMatch<FeedResponse>) => {
  // React Router v7 deprecates `UIMatch.data` in favour of `loaderData`; v6 only has `data`
  const feed = (props.loaderData ?? props.data)?.feed
  return feed ? <span>{feed.title || feed.file_name || feed.id}</span> : null
}

export const loader = async ({ params }: LoaderFunctionArgs) =>
  sdk.client.fetch<FeedResponse>(`/admin/feeds/${params.id}`)

export const handle = {
  breadcrumb: (match: UIMatch<FeedResponse>) => <Breadcrumb {...match} />,
}

export default FeedPage
