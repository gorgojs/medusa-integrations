import { SquareGreenSolid, SquareRedSolid } from "@medusajs/icons"
import {
  Badge,
  createDataTableColumnHelper,
  DataTable,
  type DataTablePaginationState,
  Text,
  Tooltip,
  useDataTable,
} from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { Header } from "../../../common/header"
import { DateCell } from "../../../common/table/date-cell"
import { PlaceholderCell } from "../../../common/table/placeholder-cell"
import { retailcrmFeedsKey } from "../../../../hooks/use-retailcrm-feed"
import { fileExtension } from "../../../../lib/constants"
import { sdk } from "../../../../lib/sdk"
import { getFeedUrl, getScheduleLabel } from "../../../../lib/utils"
import type { RetailcrmFeed, RetailcrmFeedsResponse } from "../../../../types"
import { FeedLink } from "../feed-link"

const PAGE_SIZE = 20

const columnHelper = createDataTableColumnHelper<RetailcrmFeed>()

export const FeedListTable = ({
  stateModal,
  openModal,
}: {
  stateModal: boolean
  openModal: () => void
}) => {
  const { t } = useTranslation("gorgo")
  const navigate = useNavigate()
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageSize: PAGE_SIZE,
    pageIndex: 0,
  })
  const offset = useMemo(() => pagination.pageIndex * PAGE_SIZE, [pagination])

  const { data, isLoading } = useQuery<RetailcrmFeedsResponse>({
    queryKey: [...retailcrmFeedsKey, PAGE_SIZE, offset],
    queryFn: () =>
      sdk.client.fetch<RetailcrmFeedsResponse>("/admin/retailcrm-feeds", {
        query: { limit: PAGE_SIZE, offset },
      }),
  })

  const columns = [
    columnHelper.accessor("title", {
      header: t("feedRetailcrm.feeds.fields.title"),
    }),
    columnHelper.accessor("file_name", {
      header: t("feedRetailcrm.feeds.fields.fileName"),
      cell: ({ getValue }) => `${getValue()}${fileExtension}`,
    }),
    columnHelper.display({
      id: "feed_url",
      header: t("feedRetailcrm.feeds.fields.feedUrl"),
      cell: ({ row }) => {
        const url = getFeedUrl(row.original)
        if (!url) {
          return <PlaceholderCell />
        }
        return (
          <div onClick={(event) => event.stopPropagation()}>
            <FeedLink url={url} />
          </div>
        )
      },
    }),
    columnHelper.accessor("last_export_at", {
      header: t("feedRetailcrm.feeds.fields.lastExport"),
      cell: ({ getValue }) => <DateCell date={getValue()} mode="relative" />,
    }),
    columnHelper.accessor("is_active", {
      header: t("feedRetailcrm.feeds.fields.status"),
      cell: ({ getValue, row }) => {
        const isActive = getValue()
        const lastError = row.original.last_error
        return (
          <div className="flex flex-col gap-y-0.5">
            <div className="flex items-center gap-1">
              {isActive ? <SquareGreenSolid /> : <SquareRedSolid />}
              <Text size="small" leading="compact">
                {isActive
                  ? t("feedRetailcrm.general.active")
                  : t("feedRetailcrm.general.inactive")}
              </Text>
            </div>
            {lastError && (
              <Tooltip content={lastError} className="z-10 max-w-xs">
                <Text
                  size="xsmall"
                  leading="compact"
                  className="text-ui-fg-error max-w-[200px] truncate"
                >
                  {lastError}
                </Text>
              </Tooltip>
            )}
          </div>
        )
      },
    }),
    columnHelper.accessor("schedule", {
      header: t("feedRetailcrm.feeds.fields.schedule"),
      cell: ({ getValue }) => (
        <Badge size="2xsmall">
          <Text size="xsmall" leading="compact">
            {getScheduleLabel(getValue(), t)}
          </Text>
        </Badge>
      ),
    }),
  ]

  const table = useDataTable({
    columns,
    data: data?.retailcrm_feeds ?? [],
    getRowId: (row) => row.id,
    rowCount: data?.count ?? 0,
    isLoading,
    pagination: {
      state: pagination,
      onPaginationChange: setPagination,
    },
    onRowClick(_, row) {
      navigate(row.id)
    },
  })

  return (
    <DataTable instance={table}>
      <Header
        key={stateModal ? "create-open" : "create-closed"}
        title={t("feedRetailcrm.feeds.domain")}
        actions={[
          {
            type: "button",
            props: {
              children: t("feedRetailcrm.actions.create"),
              variant: "secondary",
              onClick: () => openModal(),
            },
          },
        ]}
      />
      <DataTable.Table />
      <DataTable.Pagination />
    </DataTable>
  )
}
