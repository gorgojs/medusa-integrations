import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Container, Copy, Heading, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

declare const __BACKEND_URL__: string | undefined

// Check and Pay are required, Confirm only for a two-stage payment, the rest are optional.
const NOTIFICATIONS = [
  { kind: "check", marker: "required" },
  { kind: "pay", marker: "required" },
  { kind: "fail", marker: "optional" },
  { kind: "confirm", marker: "twoStage" },
  { kind: "refund", marker: "optional" },
  { kind: "cancel", marker: "optional" },
] as const

/** `__BACKEND_URL__` may be empty or relative (`/`) when Admin is served by the backend itself. */
function backendUrl(): string {
  return new URL(__BACKEND_URL__ || "/", window.location.origin).href.replace(/\/+$/, "")
}

const CloudPaymentsNotificationsWidget = () => {
  const { t } = useTranslation("gorgo")
  const base = backendUrl()

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{t("cloudpayments.notifications.title")}</Heading>
      </div>
      {NOTIFICATIONS.map(({ kind, marker }) => {
        const url = `${base}/hooks/cloudpayments/${kind}`

        return (
          <div key={kind} className="flex items-center gap-x-3 px-6 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-y-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <Text size="small" leading="compact" weight="plus">
                  {t(`cloudpayments.notifications.kinds.${kind}`)}
                </Text>
                <Text size="small" leading="compact" className="text-ui-fg-muted">
                  {t(`cloudpayments.notifications.markers.${marker}`)}
                </Text>
              </div>
              <Text size="small" leading="compact" className="text-ui-fg-subtle break-all">
                {url}
              </Text>
            </div>
            <Copy content={url} className="text-ui-fg-muted shrink-0" />
          </div>
        )
      })}
      <div className="px-6 py-4">
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          {t("cloudpayments.notifications.format")}
        </Text>
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "gorgo.integration.cloudpayments.side",
})

export default CloudPaymentsNotificationsWidget
