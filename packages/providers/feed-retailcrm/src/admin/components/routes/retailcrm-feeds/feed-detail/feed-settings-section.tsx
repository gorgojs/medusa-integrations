import { Pencil } from "@medusajs/icons"
import {
  Button,
  Container,
  Drawer,
  Heading,
  Hint,
  Input,
  Label,
  Select,
  Text,
  toast,
  useToggleState,
} from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router-dom"

import { Header } from "../../../common/header"
import { SectionRow } from "../../../common/section-row"
import {
  retailcrmFeedKey,
  retailcrmFeedsKey,
  useRetailcrmFeed,
} from "../../../../hooks/use-retailcrm-feed"
import { sdk } from "../../../../lib/sdk"
import { getErrorMessage } from "../../../../lib/utils"
import type { RetailcrmFeedInput, RetailcrmFeedResponse } from "../../../../types"

const WEIGHT_UNITS = ["g", "kg"] as const
const DIMENSION_UNITS = ["mm", "cm", "m"] as const

type Unit<T extends readonly string[]> = T[number]

const Field = ({
  id,
  label,
  hint,
  children,
}: {
  id: string
  label: string
  hint: string
  children: React.ReactNode
}) => (
  <div className="flex flex-col gap-y-2">
    <Label htmlFor={id} size="small">
      {label}
    </Label>
    {children}
    <Hint>{hint}</Hint>
  </div>
)

export const FeedSettingsSection = () => {
  const { t } = useTranslation("gorgo")
  const { id } = useParams()
  const queryClient = useQueryClient()
  const feed = useRetailcrmFeed(id)
  const [editOpen, openEdit, closeEdit] = useToggleState()

  const [shopName, setShopName] = useState("")
  const [company, setCompany] = useState("")
  const [salesChannelId, setSalesChannelId] = useState("")
  const [currencyCode, setCurrencyCode] = useState("")
  const [productUrlTemplate, setProductUrlTemplate] = useState("")
  const [weightUnit, setWeightUnit] = useState<Unit<typeof WEIGHT_UNITS>>("g")
  const [dimensionUnit, setDimensionUnit] =
    useState<Unit<typeof DIMENSION_UNITS>>("cm")

  const settings = feed?.settings

  useEffect(() => {
    if (feed) {
      setShopName(feed.settings?.shop_name ?? "")
      setCompany(feed.settings?.company ?? "")
      setSalesChannelId(feed.settings?.sales_channel_id ?? "")
      setCurrencyCode(feed.settings?.currency_code ?? "")
      setProductUrlTemplate(feed.settings?.product_url_template ?? "")
      setWeightUnit(feed.settings?.weight_unit ?? "g")
      setDimensionUnit(feed.settings?.dimension_unit ?? "cm")
    }
  }, [feed])

  const { data: salesChannelsData } = useQuery({
    queryKey: ["retailcrm-feed-sales-channels"],
    queryFn: () => sdk.admin.salesChannel.list({ limit: 100 }),
  })
  const { data: storesData } = useQuery({
    queryKey: ["retailcrm-feed-store"],
    queryFn: () => sdk.admin.store.list(),
  })

  const salesChannels = salesChannelsData?.sales_channels ?? []
  const currencies = (
    storesData?.stores?.[0]?.supported_currencies ?? []
  ).map((currency) => currency.currency_code)

  const { mutate: updateSettings, isPending } = useMutation({
    mutationFn: (body: RetailcrmFeedInput) =>
      sdk.client.fetch<RetailcrmFeedResponse>(`/admin/retailcrm-feeds/${id}`, {
        method: "POST",
        body,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: retailcrmFeedKey(id) })
      queryClient.invalidateQueries({ queryKey: retailcrmFeedsKey })
      closeEdit()
      toast.success(t("feedRetailcrm.general.success"), {
        description: t("feedRetailcrm.feeds.toasts.saved"),
      })
    },
    onError: (error) => {
      toast.error(t("feedRetailcrm.general.error"), {
        description: getErrorMessage(error),
      })
    },
  })

  const saveSettings = () =>
    updateSettings({
      settings: {
        shop_name: shopName.trim() || undefined,
        company: company.trim() || undefined,
        sales_channel_id: salesChannelId || undefined,
        currency_code: currencyCode || undefined,
        product_url_template: productUrlTemplate.trim() || undefined,
        weight_unit: weightUnit,
        dimension_unit: dimensionUnit,
      },
    })

  const salesChannelName =
    salesChannels.find((channel) => channel.id === settings?.sales_channel_id)
      ?.name ?? settings?.sales_channel_id
  const isReady = Boolean(settings?.sales_channel_id && settings?.currency_code)
  // A saved currency the store no longer supports stays selectable.
  const currencyOptions = currencyCode && !currencies.includes(currencyCode)
    ? [...currencies, currencyCode]
    : currencies

  return (
    <Container className="divide-y p-0">
      <Header
        title={t("feedRetailcrm.settings.title")}
        subtitle={t("feedRetailcrm.settings.subtitle")}
        actions={[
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
                  ],
                },
              ],
            },
          },
        ]}
      />
      {feed && !isReady && (
        <div className="px-6 py-4">
          <Text size="small" leading="compact" className="text-ui-fg-error">
            {t("feedRetailcrm.settings.notReady")}
          </Text>
        </div>
      )}
      <SectionRow
        title={t("feedRetailcrm.settings.fields.shopName")}
        value={settings?.shop_name}
        className="break-all"
      />
      <SectionRow
        title={t("feedRetailcrm.settings.fields.company")}
        value={settings?.company}
        className="break-all"
      />
      <SectionRow
        title={t("feedRetailcrm.settings.fields.salesChannel")}
        value={salesChannelName}
      />
      <SectionRow
        title={t("feedRetailcrm.settings.fields.currency")}
        value={settings?.currency_code?.toUpperCase()}
      />
      <SectionRow
        title={t("feedRetailcrm.settings.fields.productUrlTemplate")}
        value={settings?.product_url_template}
        className="break-all"
      />
      <SectionRow
        title={t("feedRetailcrm.settings.fields.weightUnit")}
        value={t(`feedRetailcrm.settings.units.${settings?.weight_unit ?? "g"}`)}
      />
      <SectionRow
        title={t("feedRetailcrm.settings.fields.dimensionUnit")}
        value={t(
          `feedRetailcrm.settings.units.${settings?.dimension_unit ?? "cm"}`
        )}
      />

      <Drawer
        open={editOpen}
        onOpenChange={(open) => {
          if (!open) closeEdit()
        }}
      >
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title asChild>
              <Heading>{t("feedRetailcrm.settings.edit.title")}</Heading>
            </Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="overflow-y-auto">
            <div className="flex flex-col gap-y-4">
              <Field
                id="shop-name"
                label={t("feedRetailcrm.settings.fields.shopName")}
                hint={t("feedRetailcrm.settings.hints.shopName")}
              >
                <Input
                  id="shop-name"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                />
              </Field>
              <Field
                id="shop-company"
                label={t("feedRetailcrm.settings.fields.company")}
                hint={t("feedRetailcrm.settings.hints.company")}
              >
                <Input
                  id="shop-company"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                />
              </Field>
              <Field
                id="sales-channel"
                label={t("feedRetailcrm.settings.fields.salesChannel")}
                hint={t("feedRetailcrm.settings.hints.salesChannel")}
              >
                <Select value={salesChannelId} onValueChange={setSalesChannelId}>
                  <Select.Trigger id="sales-channel">
                    <Select.Value
                      placeholder={t(
                        "feedRetailcrm.settings.placeholders.salesChannel"
                      )}
                    />
                  </Select.Trigger>
                  <Select.Content>
                    {salesChannels.map((channel) => (
                      <Select.Item key={channel.id} value={channel.id}>
                        {channel.name}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              </Field>
              <Field
                id="currency"
                label={t("feedRetailcrm.settings.fields.currency")}
                hint={t("feedRetailcrm.settings.hints.currency")}
              >
                <Select value={currencyCode} onValueChange={setCurrencyCode}>
                  <Select.Trigger id="currency">
                    <Select.Value
                      placeholder={t(
                        "feedRetailcrm.settings.placeholders.currency"
                      )}
                    />
                  </Select.Trigger>
                  <Select.Content>
                    {currencyOptions.map((code) => (
                      <Select.Item key={code} value={code}>
                        {code.toUpperCase()}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              </Field>
              <Field
                id="product-url-template"
                label={t("feedRetailcrm.settings.fields.productUrlTemplate")}
                hint={t("feedRetailcrm.settings.hints.productUrlTemplate")}
              >
                <Input
                  id="product-url-template"
                  value={productUrlTemplate}
                  placeholder={t(
                    "feedRetailcrm.settings.placeholders.productUrlTemplate"
                  )}
                  onChange={(e) => setProductUrlTemplate(e.target.value)}
                />
              </Field>
              <Field
                id="weight-unit"
                label={t("feedRetailcrm.settings.fields.weightUnit")}
                hint={t("feedRetailcrm.settings.hints.weightUnit")}
              >
                <Select
                  value={weightUnit}
                  onValueChange={(value) =>
                    setWeightUnit(value as Unit<typeof WEIGHT_UNITS>)
                  }
                >
                  <Select.Trigger id="weight-unit">
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    {WEIGHT_UNITS.map((unit) => (
                      <Select.Item key={unit} value={unit}>
                        {t(`feedRetailcrm.settings.units.${unit}`)}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              </Field>
              <Field
                id="dimension-unit"
                label={t("feedRetailcrm.settings.fields.dimensionUnit")}
                hint={t("feedRetailcrm.settings.hints.dimensionUnit")}
              >
                <Select
                  value={dimensionUnit}
                  onValueChange={(value) =>
                    setDimensionUnit(value as Unit<typeof DIMENSION_UNITS>)
                  }
                >
                  <Select.Trigger id="dimension-unit">
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    {DIMENSION_UNITS.map((unit) => (
                      <Select.Item key={unit} value={unit}>
                        {t(`feedRetailcrm.settings.units.${unit}`)}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              </Field>
            </div>
          </Drawer.Body>
          <Drawer.Footer>
            <div className="flex items-center justify-end gap-x-2">
              <Drawer.Close asChild>
                <Button size="small" variant="secondary">
                  {t("feedRetailcrm.actions.cancel")}
                </Button>
              </Drawer.Close>
              <Button size="small" onClick={saveSettings} isLoading={isPending}>
                {t("feedRetailcrm.actions.save")}
              </Button>
            </div>
          </Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}
