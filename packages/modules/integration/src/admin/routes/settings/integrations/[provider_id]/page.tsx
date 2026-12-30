import {
  Container,
  Heading,
  Text,
  Badge,
  StatusBadge,
  IconButton,
  DropdownMenu,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { EllipsisHorizontal, Trash, Spinner } from "@medusajs/icons"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { useNavigate, useParams } from "react-router-dom"
import { useState } from "react"
import { FetchError } from "@medusajs/js-sdk"
import { JsonViewSection, LayoutComposer } from "@medusajs/dashboard/components"
import { sdk } from "../../../../lib/sdk"
import { toModuleProviderId } from "../../../../lib/provider-id"
import { IntegrationIcon } from "../../../../components/integration-icon"
import { IntegrationSettings } from "../../../../components/integration-form/integration-settings"
import { IntegrationSettingsSection } from "../../../../components/integration-form/settings-section"
import { SectionRow } from "../../../../components/section-row"
import { LicenseSummary } from "../../../../components/license-summary"
import { IntegrationEventLogSection } from "../../../../components/integration-event-log-section"
import { useIntegration } from "../../../../lib/integrations"
import { useLicenseStatus } from "../../../../lib/license"
import { registerIntegrationSettingsSlot } from "../../../../lib/settings-slot"
import { invalidateChanges } from "../../../../lib/changes"
import { IntegrationHistorySection } from "../../../../components/history/history-section"
import { ChangeDrawer, useChangeParam } from "../../../../components/history/change-drawer"
import { MetadataSection } from "../../../../components/metadata/metadata-section"
import { EditMetadataDrawer } from "../../../../components/metadata/edit-metadata-drawer"
import {
  integrationWidgetZone,
  JSON_VIEW_SECTION_ENTRY,
  METADATA_SECTION_ENTRY,
} from "../../../../../lib/page-layout"
import type { IntegrationSectionData, UiSection } from "../../../../../types"

// Admin imports every plugin's entry before it renders, so other plugins find the component by then.
// Registered here, in a module the entry imports: a bundler could drop a file of its own as unused.
registerIntegrationSettingsSlot(IntegrationSettings)

const EditPage = () => {
  const { t } = useTranslation("gorgo")
  const { provider_id } = useParams()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const prompt = usePrompt()
  const [editingMetadata, setEditingMetadata] = useState(false)
  const { changeId, open: openChange, close: closeChange } = useChangeParam()

  // Single query: the resource endpoint returns descriptor (UI schema) + current values.
  const { data, isLoading } = useIntegration(provider_id)

  // Display query of its own: a free integration simply has no entry and shows no license block.
  const { data: licenseData } = useLicenseStatus()

  const descriptor = data?.descriptor
  const record = data?.integration
  const isConfigured = !!record
  // A configured row whose stored config still fails full validation (missing required
  // fields somewhere, or a cross-section rule). Incomplete configs don't resolve at runtime.
  const isComplete = data?.is_complete ?? false

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["integration", provider_id] })
    qc.invalidateQueries({ queryKey: ["integration-overview"] })
    // A toggle and a deletion each add an entry to the change history.
    invalidateChanges(qc)
  }

  const test = useMutation({
    mutationFn: () =>
      sdk.client.fetch<{ status: string; message?: string }>(
        `/admin/integrations/${provider_id}/test-connection`,
        { method: "POST" }
      ),
    onSuccess: (r) => {
      r.status === "passed"
        ? toast.success(t("integration.toast.connectionOk"))
        : toast.warning(r.message ?? r.status)
      invalidate()
    },
    onError: (e: any) => toast.error(e?.message ?? t("integration.toast.testFailed")),
  })

  const toggleEnabled = useMutation({
    mutationFn: (next: boolean) =>
      sdk.client.fetch(`/admin/integrations/${provider_id}/enable`, {
        method: "POST",
        body: { is_enabled: next },
      }),
    onSuccess: (_d, next) => {
      toast.success(next ? t("integration.toast.enabled") : t("integration.toast.disabled"))
      invalidate()
    },
    onError: (e: any) => toast.error(e?.message ?? t("integration.toast.updateFailed")),
  })

  const remove = useMutation({
    mutationFn: () =>
      sdk.client.fetch(`/admin/integrations/${provider_id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("integration.toast.deleted"))
      invalidate()
      navigate("/settings/integrations")
    },
    onError: (e: any) => toast.error(e?.message ?? t("integration.toast.deleteFailed")),
  })

  const onDelete = async () => {
    const confirmed = await prompt({
      title: t("integration.delete.title"),
      description: t("integration.delete.description", {
        name: descriptor ? t(descriptor.displayName) : "",
      }),
      confirmText: t("integration.actions.delete"),
      cancelText: t("integration.actions.cancel"),
    })
    if (confirmed) remove.mutate()
  }

  if (isLoading) {
    return (
      <Container className="flex items-center justify-center p-8">
        <Spinner className="text-ui-fg-subtle animate-spin" />
      </Container>
    )
  }

  if (!descriptor) {
    throw new FetchError(
      `Integration with provider_id: ${provider_id} was not found`,
      "There is no page at this address",
      404
    )
  }

  const version = data?.version ?? null
  const author = data?.author ?? null
  const authorUrl = data?.author_url ?? null

  // Same two-badge mapping as the list's StatusCell.
  const lifecycle = !isConfigured
    ? { color: "grey" as const, label: t("integration.status.notConfigured") }
    : !isComplete
      ? { color: "orange" as const, label: t("integration.status.incomplete") }
      : record!.is_enabled
        ? { color: "green" as const, label: t("integration.status.enabled") }
        : { color: "grey" as const, label: t("integration.status.disabled") }

  const connection = descriptor.hasTestConnection
    ? record?.last_test?.status === "passed"
      ? { color: "green" as const, label: t("integration.status.connected") }
      : record?.last_test?.status === "failed"
        ? { color: "red" as const, label: t("integration.status.connectionFailed") }
        : null
    : null

  const license = licenseData?.packages.find((entry) => entry.identifiers.includes(descriptor.identifier))

  // Data handed to provider-supplied custom-section widgets (injected via LayoutComposer's
  // per-plugin zone). Secrets are never included.
  const sectionData: IntegrationSectionData = {
    providerId: provider_id!,
    identifier: descriptor.identifier,
    values: (record?.values as Record<string, unknown>) ?? {},
    isComplete,
  }

  const renderSection = (section: UiSection) => (
    <LayoutComposer.Entry id={section.id}>
      <IntegrationSettingsSection
        key={section.id}
        providerId={provider_id!}
        section={section}
        record={record ?? null}
      />
    </LayoutComposer.Entry>
  )

  // Sections opt into the side column via the descriptor's `column` (default "main").
  const mainSections = descriptor.sections.filter((s) => s.column !== "side")
  const sideSections = descriptor.sections.filter((s) => s.column === "side")

  // Shown for an unconfigured integration too: its history survives a deletion. The layout only
  // renders the columns it has, so a single-column layout gets the history at the end of `main`.
  const historyInSide = descriptor.preferredLayoutId === "core:two-column"
  const history = (
    <LayoutComposer.Entry id="history">
      <IntegrationHistorySection
        providerId={provider_id!}
        descriptor={descriptor}
        onSelect={(change) => openChange(change.id)}
      />
    </LayoutComposer.Entry>
  )

  // The journal goes to the side column where the layout has one, else under the main sections.
  const logs = (
    <LayoutComposer.Entry id="logs">
      <IntegrationEventLogSection
        identifier={descriptor.identifier}
        instanceId={descriptor.instanceId ?? null}
        name={t(descriptor.displayName)}
        docsUrl={descriptor.docsUrl}
      />
    </LayoutComposer.Entry>
  )
  const eventLogInSide = descriptor.preferredLayoutId === "core:two-column"

  const main = (
    <>
      {/* Identity / overview card */}
      <LayoutComposer.Entry id="main">
        <Container className="divide-y p-0">
          <div className="flex flex-col gap-y-3 px-6 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-x-3">
                <IntegrationIcon src={descriptor.icon} alt={t(descriptor.displayName)} />
                <div className="flex flex-col gap-y-1">
                  <div className="flex items-center gap-x-2">
                    <Heading>{t(descriptor.displayName)}</Heading>
                    {provider_id && (
                      <Badge size="2xsmall" color="grey">
                        {toModuleProviderId(provider_id, descriptor.category)}
                      </Badge>
                    )}
                  </div>
                  {version && (
                    <Text size="xsmall" leading="compact" className="text-ui-fg-subtle">
                      {t("integration.meta.version", { version })}
                      {author && (
                        <>
                          {" • "}{t("integration.meta.authorPrefix")}{" "}
                          {authorUrl ? (
                            <a
                              href={authorUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-ui-fg-interactive"
                            >
                              {author}
                            </a>
                          ) : (
                            author
                          )}
                        </>
                      )}
                    </Text>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-x-2">
                <StatusBadge color={lifecycle.color}>{lifecycle.label}</StatusBadge>
                {connection && <StatusBadge color={connection.color}>{connection.label}</StatusBadge>}
                {isConfigured && (
                  <DropdownMenu>
                    <DropdownMenu.Trigger asChild>
                      <IconButton size="small" variant="transparent">
                        <EllipsisHorizontal />
                      </IconButton>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content>
                      {descriptor.hasTestConnection && record!.is_enabled && isComplete && (
                        <DropdownMenu.Item disabled={test.isPending} onClick={() => test.mutate()}>
                          {t("integration.actions.test")}
                        </DropdownMenu.Item>
                      )}
                      {isConfigured && (
                        <DropdownMenu.Item
                          disabled={toggleEnabled.isPending}
                          onClick={() => toggleEnabled.mutate(!record!.is_enabled)}
                        >
                          {record!.is_enabled ? t("integration.actions.disable") : t("integration.actions.enable")}
                        </DropdownMenu.Item>
                      )}
                      {isConfigured && <DropdownMenu.Separator />}
                      {isConfigured && (
                        <DropdownMenu.Item className="gap-x-2" onClick={onDelete}>
                          <Trash className="text-ui-fg-subtle" />
                          {t("integration.actions.delete")}
                        </DropdownMenu.Item>
                      )}
                    </DropdownMenu.Content>
                  </DropdownMenu>
                )}
              </div>
            </div>
            {descriptor.description && (
              <Text size="small" className="text-ui-fg-subtle">
                {t(descriptor.description)}
              </Text>
            )}
            {license && <LicenseSummary entry={license} />}
          </div>

          <SectionRow label={t("integration.labels.category")}>
            <Badge size="2xsmall" color="grey">
              {t(`integration.categories.${descriptor.category}`)}
            </Badge>
          </SectionRow>
        </Container>
      </LayoutComposer.Entry>

      {/* Main-column descriptor sections */}
      {mainSections.map(renderSection)}
      {!eventLogInSide && logs}
      {!historyInSide && history}

      {/* Metadata, then the stored record as the API returns it, last in `main` like on Medusa's own
          detail pages. An unconfigured integration has no record: saving metadata alone would
          create one, so neither is shown until the settings are saved. */}
      {record && (
        <LayoutComposer.Entry id={METADATA_SECTION_ENTRY}>
          <MetadataSection metadata={record.metadata} onEdit={() => setEditingMetadata(true)} />
        </LayoutComposer.Entry>
      )}
      {record && (
        <LayoutComposer.Entry id={JSON_VIEW_SECTION_ENTRY}>
          <JsonViewSection data={record} />
        </LayoutComposer.Entry>
      )}

      {record && editingMetadata && (
        <EditMetadataDrawer
          open
          onOpenChange={(open) => !open && setEditingMetadata(false)}
          providerId={provider_id!}
          metadata={record.metadata}
        />
      )}

      <ChangeDrawer changeId={changeId} onClose={closeChange} />
    </>
  )

  const side = (
    <>
      {sideSections.map(renderSection)}
      {eventLogInSide && logs}
      {historyInSide && history}
    </>
  )

  return (
    <LayoutComposer
      widgetsZonePrefix={integrationWidgetZone(descriptor.identifier)}
      preferredLayoutId={descriptor.preferredLayoutId}
      sections={{ main, side }}
      data={sectionData}
      hasOutlet={false}
    />
  )
}

/**
 * Breadcrumb for a single integration. Shows the (translated) display name — reusing the same
 * `["integration", provider_id]` query the page uses, so it reads from the React Query cache
 * (no extra request when arriving from the list; one shared fetch on a deep link). Medusa
 * renders this via the route's `handle.breadcrumb` (`useMatches`); `provider_id` is falled back
 * to while the descriptor loads.
 */
const IntegrationBreadcrumb = ({ params }: { params: { provider_id?: string } }) => {
  const { t } = useTranslation("gorgo")
  const providerId = params.provider_id
  const { data } = useIntegration(providerId)
  const descriptor = data?.descriptor
  if (!descriptor) return <></>
  const name = t(descriptor.displayName)
  return (<>
    {name + " "}
    <Badge size="2xsmall" color="grey">{providerId}</Badge>
  </>)
}

export const handle = {
  breadcrumb: ({ params }: { params: { provider_id?: string } }) => (
    <IntegrationBreadcrumb params={params} />
  ),
}

export default EditPage
