import { ArrowDownTray, ArrowUpRightOnBox, BuildingStorefront, Plus, Spinner } from "@medusajs/icons"
import {
  Container,
  Heading,
  Text,
  Button,
  StatusBadge,
  Tabs,
  Input,
  Drawer,
  Tooltip,
} from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"
import { sdk } from "../../../../lib/sdk"
import { IntegrationIcon } from "../../../../components/integration-icon"
import { Markdown } from "../../../../components/markdown"
import { QualityScore } from "../../../../components/quality-score"
import type {
  AdminIntegrationCatalogResponse,
  CatalogItem,
  CatalogPricing,
} from "../../../../../types"

const PUBLISH_URL = "https://docs.gorgojs.com/medusa-modules/integration"
const API_URL = "https://gorgojs.com"

/**
 * `icon` is either a data URI or a path on the Gorgo host
 */
const iconSrc = (icon: string) => (icon.startsWith("data:") ? icon : API_URL + icon)

/** A price in the Admin's own notation, whole units when the amount is whole. */
const formatMoney = (language: string, amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat(language, {
      style: "currency",
      currency,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount)
  } catch {
    return `${amount} ${currency}`
  }
}

const YEAR_DAYS = 365

/** A smaller install count is not shown, the same threshold as on gorgojs.com. */
const MIN_SHOWN_INSTALLS = 10

/** Splits a translated price line around the price, so the words next to it can be muted. */
const aroundPrice = (line: (price: string) => string) => {
  const mark = "\u0000"
  const [before = "", after = ""] = line(mark).split(mark)
  return { before: before.trim(), after: after.trim() }
}

/**
 * The price of a paid integration: the month it is sold by, or a year divided by 12 with the sum
 * charged under it, or the cheapest term after "from". One price per card, so cards compare
 * integrations rather than terms.
 */
const CatalogPrice = ({ pricing }: { pricing: CatalogPricing }) => {
  const { t, i18n } = useTranslation("gorgo")
  const yearly = pricing.monthly ? undefined : pricing.terms.find((term) => term.days === YEAR_DAYS)
  const lead =
    pricing.monthly ??
    (yearly && { ...yearly, amount: Math.round(yearly.amount / 12) }) ??
    [...pricing.terms].sort((a, b) => a.amount - b.amount)[0]
  const key = pricing.monthly || yearly ? "perMonth" : "from"
  const { before, after } = aroundPrice((price) => t(`integration.browse.${key}`, { price }))
  return (
    <div className="flex min-w-0 flex-col">
      <p className="txt-compact-small text-ui-fg-subtle flex flex-wrap items-baseline gap-x-1">
        {before && <span>{before}</span>}
        <span className="txt-compact-medium-plus text-ui-fg-base tabular-nums">
          {formatMoney(i18n.language, lead.amount, lead.currencyCode)}
        </span>
        {after && <span>{after}</span>}
      </p>
      {yearly && (
        <Text size="xsmall" className="text-ui-fg-subtle tabular-nums">
          {t("integration.browse.billedYearly", {
            price: formatMoney(i18n.language, yearly.amount, yearly.currencyCode),
          })}
        </Text>
      )}
    </div>
  )
}

/** Paid integrations first, then the free ones, the most downloaded first. */
const sortCatalog = (items: CatalogItem[]) =>
  [...items].sort((a, b) => {
    if (!a.pricing !== !b.pricing) return a.pricing ? -1 : 1
    return a.pricing ? 0 : (b.downloads ?? 0) - (a.downloads ?? 0)
  })

/** The card of gorgojs.com and the Gorgo dashboard: what it is, then the price and one action. */
const CatalogCard = ({ item, onAdd }: { item: CatalogItem; onAdd: () => void }) => {
  const { t, i18n } = useTranslation("gorgo")
  const navigate = useNavigate()
  const installs = item.activeInstalls ?? 0
  const usage = item.pricing ? (
    installs >= MIN_SHOWN_INSTALLS && (
      <span className="flex items-center gap-x-1.5">
        <BuildingStorefront className="text-ui-fg-muted shrink-0" />
        {t("integration.browse.installs", { count: installs })}
      </span>
    )
  ) : typeof item.downloads === "number" ? (
    <Tooltip content={t("integration.browse.downloads")}>
      <span className="flex items-center gap-x-1.5 tabular-nums">
        <ArrowDownTray className="text-ui-fg-muted shrink-0" />
        <span className="sr-only">{t("integration.browse.downloads")}: </span>
        {item.downloads.toLocaleString(i18n.language)}
      </span>
    </Tooltip>
  ) : null

  return (
    <div className="shadow-borders-base bg-ui-bg-base flex flex-col rounded-lg">
      <div className="flex flex-1 flex-col gap-y-3 p-4">
        <div className="flex min-h-5 items-center justify-between gap-x-2">
          <Text size="xsmall" leading="compact" className="text-ui-fg-muted truncate">
            {t(`integration.categories.${item.category}`)}
          </Text>
          {item.installed && (
            <StatusBadge color="green" className="shrink-0">
              {t("integration.browse.installed")}
            </StatusBadge>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-x-3">
          <IntegrationIcon src={iconSrc(item.icon)} alt="" />
          <div className="flex min-w-0 flex-col">
            <Text weight="plus" leading="compact" className="break-words">
              {item.label}
            </Text>
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              {t("integration.browse.by", { author: item.authorLocalized })}
            </Text>
          </div>
        </div>
        <Text size="small" className="text-ui-fg-subtle line-clamp-3">
          {item.shortDescription}
        </Text>
        {/* As on gorgojs.com: installs of a paid package or downloads of a free one, then its score. */}
        {(usage || item.quality) && (
          <div className="mt-auto flex min-h-5 items-center justify-between gap-x-3 pt-1">
            <span className="txt-compact-small text-ui-fg-subtle flex items-center">{usage}</span>
            {item.quality && <QualityScore quality={item.quality} />}
          </div>
        )}
      </div>
      <div className="mx-4 flex min-h-[72px] items-center justify-between gap-x-3 border-t py-3">
        {item.pricing ? (
          <CatalogPrice pricing={item.pricing} />
        ) : (
          <span className="txt-compact-medium-plus text-ui-fg-base">{t("integration.browse.free")}</span>
        )}
        {/* A paid integration is bought in the Gorgo dashboard; once installed it is already paid for. */}
        {item.installed && item.provider_id ? (
          <Button
            size="small"
            variant="secondary"
            className="shrink-0"
            onClick={() => navigate(`/settings/integrations/${item.provider_id}`)}
          >
            {t("integration.browse.settings")}
          </Button>
        ) : item.pricing ? (
          <Button size="small" className="shrink-0" asChild>
            <a href={item.pricing.checkoutUrl} target="_blank" rel="noopener noreferrer">
              {t("integration.browse.buy")}
            </a>
          </Button>
        ) : (
          <Button size="small" variant="secondary" className="shrink-0" onClick={onAdd}>
            <Plus />
            {t("integration.browse.add")}
          </Button>
        )}
      </div>
    </div>
  )
}

const InstallModal = ({
  item,
  onOpenChange,
}: {
  item: CatalogItem | null
  onOpenChange: (open: boolean) => void
}) => {
  const { t, i18n } = useTranslation("gorgo")
  const lang = i18n.language.split("-")[0] === "ru" ? "ru" : "en"
  const source = item?.docsSnippet?.[lang] || item?.docsSnippet?.en || item?.docsSnippet?.ru || ""

  return (
    <Drawer open={!!item} onOpenChange={onOpenChange}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title asChild>
            <div className="flex items-center gap-x-2">
              {item && <IntegrationIcon src={iconSrc(item.icon)} alt={item.label} size="small" />}
              <span>{item?.label}</span>
            </div>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-1 flex-col gap-y-4 overflow-auto">
          {source.trim() ? (
            <Markdown source={source} truncatedLabel={t("integration.browse.install_truncated")} />
          ) : (
            <Text size="small" className="text-ui-fg-subtle">
              {t("integration.browse.install_empty")}
            </Text>
          )}
        </Drawer.Body>
        <Drawer.Footer>
          <Drawer.Close asChild>
            <Button size="small" variant="secondary">
              {t("integration.actions.cancel")}
            </Button>
          </Drawer.Close>
          {item?.docsUrl && (
            <Button size="small" variant="primary" asChild>
              <a href={item.docsUrl} target="_blank" rel="noopener noreferrer">
                {t("integration.browse.install_docs")}
                <ArrowUpRightOnBox />
              </a>
            </Button>
          )}
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

const BrowsePage = () => {
  const { t } = useTranslation("gorgo")
  const [activeTab, setActiveTab] = useState("all")
  const [search, setSearch] = useState("")
  const [installItem, setInstallItem] = useState<CatalogItem | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ["integration-catalog"],
    queryFn: () => sdk.client.fetch<AdminIntegrationCatalogResponse>("/admin/integrations/catalog"),
  })

  const items = useMemo(() => sortCatalog(data?.integrations ?? []), [data])
  const categories = useMemo(() => [...new Set(items.map((i) => i.category))], [items])

  const q = search.trim().toLowerCase()
  const filtered = items.filter((i) => {
    if (activeTab !== "all" && i.category !== activeTab) return false
    if (q && ![i.label, i.shortDescription, i.npm].some((s) => s.toLowerCase().includes(q))) return false
    return true
  })

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="divide-y p-0">
        <div className="flex items-start justify-between px-6 py-4">
          <div className="flex flex-col gap-1">
            <Heading level="h2">{t("integration.browse.title")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {t("integration.browse.subtitle")}
            </Text>
          </div>
          {false && (
            <Button size="small" variant="primary" asChild>
              <a href={PUBLISH_URL} target="_blank" rel="noreferrer">
                <Plus />
                {t("integration.browse.publish")}
              </a>
            </Button>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-4">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <Tabs.List>
              <Tabs.Trigger value="all">{t("integration.list.tabs.all")}</Tabs.Trigger>
              {categories.map((c) => (
                <Tabs.Trigger key={c} value={c}>
                  {t(`integration.categories.${c}`)}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
          </Tabs>
          <div className="w-64">
            <Input
              placeholder={t("integration.browse.searchPlaceholder")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </Container>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <Spinner className="text-ui-fg-subtle animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex items-center justify-center py-8">
          <Text size="small" className="text-ui-fg-subtle">
            {t("integration.list.emptyFiltered")}
          </Text>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {filtered.map((item) => (
            <CatalogCard key={item.integrationId} item={item} onAdd={() => setInstallItem(item)} />
          ))}
        </div>
      )}

      <Container className="flex items-center justify-center p-4">
        <a href={PUBLISH_URL} target="_blank" rel="noreferrer" className="text-ui-fg-base txt-small">
          {t("integration.browse.learnMore")} →
        </a>
      </Container>

      <InstallModal item={installItem} onOpenChange={(open) => !open && setInstallItem(null)} />
    </div>
  )
}

const BrowseBreadcrumb = () => {
  const { t } = useTranslation("gorgo")
  return <>{t("integration.browse.title")}</>
}

export const handle = {
  breadcrumb: () => <BrowseBreadcrumb />,
}

export default BrowsePage
