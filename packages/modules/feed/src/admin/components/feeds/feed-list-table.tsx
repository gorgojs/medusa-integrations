import {
  Button,
  createDataTableColumnHelper,
  DataTable,
  type DataTablePaginationState,
  Heading,
  Text,
  Tooltip,
  useDataTable,
} from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { useFeeds } from "../../hooks/use-feeds"
import { providerLabel } from "../../lib/labels"
import type { Feed, FeedProvider } from "../../types"
import { DateText } from "../common/date-text"
import { FeedLink } from "./feed-link"
import { FeedStatus } from "./feed-status"

const PAGE_SIZE = 20

const columnHelper = createDataTableColumnHelper<Feed>()

export const FeedListTable = ({
  providers,
  onCreate,
}: {
  providers: FeedProvider[]
  /** Absent when no format keeps its settings here. */
  onCreate?: () => void
}) => {
  const { t } = useTranslation("gorgo")
  const navigate = useNavigate()
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageSize: PAGE_SIZE,
    pageIndex: 0,
  })
  const { data, isLoading } = useFeeds(PAGE_SIZE, pagination.pageIndex * PAGE_SIZE)

  const columns = [
    columnHelper.accessor("title", {
      header: t("feed.fields.title"),
      cell: ({ row }) => row.original.title || row.original.file_name || row.original.id,
    }),
    columnHelper.accessor("provider_id", {
      header: t("feed.fields.provider"),
      cell: ({ getValue }) => {
        const provider = providers.find(({ provider_id }) => provider_id === getValue())
        return provider ? providerLabel(provider, providers, t) : getValue()
      },
    }),
    columnHelper.accessor("is_active", {
      header: t("feed.fields.status"),
      cell: ({ row }) => (
        <div className="flex flex-col items-start gap-y-0.5">
          <FeedStatus feed={row.original} />
          {row.original.last_error && (
            <Tooltip content={row.original.last_error}>
              <Text size="xsmall" className="text-ui-fg-error max-w-[200px] truncate">
                {row.original.last_error}
              </Text>
            </Tooltip>
          )}
        </div>
      ),
    }),
    columnHelper.accessor("last_export_at", {
      header: t("feed.fields.lastExport"),
      cell: ({ getValue }) => <DateText date={getValue()} />,
    }),
    columnHelper.accessor("public_path", {
      header: t("feed.fields.link"),
      cell: ({ getValue }) => {
        const path = getValue()
        return path ? (
          <div onClick={(event) => event.stopPropagation()}>
            <FeedLink path={path} />
          </div>
        ) : (
          <span className="text-ui-fg-muted">-</span>
        )
      },
    }),
  ]

  const table = useDataTable({
    columns,
    data: data?.feeds ?? [],
    getRowId: (feed) => feed.id,
    rowCount: data?.count ?? 0,
    isLoading,
    pagination: { state: pagination, onPaginationChange: setPagination },
    onRowClick: (_, row) => navigate(row.id),
  })

  return (
    <DataTable instance={table}>
      <DataTable.Toolbar className="flex items-center justify-between">
        <Heading>{t("feed.list.title")}</Heading>
        {onCreate && (
          <Button size="small" variant="secondary" onClick={onCreate}>
            {t("feed.actions.create")}
          </Button>
        )}
      </DataTable.Toolbar>
      <DataTable.Table
        emptyState={{
          empty: onCreate
            ? { heading: t("feed.list.empty"), description: t("feed.list.emptyDescription") }
            : { heading: t("feed.list.empty") },
        }}
      />
      <DataTable.Pagination />
    </DataTable>
  )
}
