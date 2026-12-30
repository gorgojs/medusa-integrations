import { Alert } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

import { providerLabel } from "../../lib/labels"
import { integrationPath } from "../../lib/paths"
import type { FeedProvider } from "../../types"

/** What the list itself cannot tell: broken links to integrations and where the other feeds are. */
export const ProviderNotices = ({ providers }: { providers: FeedProvider[] }) => {
  const { t } = useTranslation("gorgo")

  if (!providers.length) {
    return (
      <Alert variant="info">
        {t("feed.list.noProviders")}. {t("feed.list.noProvidersDescription")}
      </Alert>
    )
  }
  const working = providers.filter(({ integration_id, error }) => integration_id && !error)
  const allLinked = providers.every(({ integration_id }) => integration_id)

  return (
    <>
      {providers.map(
        ({ provider_id, error }) =>
          error && (
            <Alert key={provider_id} variant="error">
              {error}
            </Alert>
          )
      )}
      {allLinked && working.length > 0 && (
        <Alert variant="info">
          {t("feed.list.allLinked")}
          <span className="flex flex-wrap gap-x-3">
            {working.map((provider) => (
              <Link
                key={provider.provider_id}
                className="text-ui-fg-interactive"
                to={integrationPath(provider.integration_id!)}
              >
                {providerLabel(provider, providers, t)}
              </Link>
            ))}
          </span>
        </Alert>
      )}
    </>
  )
}
