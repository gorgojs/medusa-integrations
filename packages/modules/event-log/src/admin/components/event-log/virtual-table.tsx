import { ArrowDownMini, ArrowUpMini } from "@medusajs/icons"
import { Skeleton, Table, Tooltip, clx, type DataTableRowData, type useDataTable } from "@medusajs/ui"
import { useVirtualizer } from "@tanstack/react-virtual"
import { createElement, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"

/** The height of a Medusa table row (`Table.Cell` is `h-12`). Every row is one line, so it is not measured. */
const ROW_HEIGHT = 48
/** Rows rendered beyond the visible ones, above and below. */
const OVERSCAN = 12
/** The rows in view are reported once the scroll has stood still this long, so a drag of the scrollbar asks for nothing. */
const SETTLE_MS = 150

/** The part of the `useDataTable` instance the table reads. `@medusajs/ui` does not export its type. */
export type TableInstance<T extends DataTableRowData> = Pick<ReturnType<typeof useDataTable<T>>, "getHeaderGroups" | "getRowModel"> & {
  /** Typed with the item, as `@medusajs/ui` types it; like `DataTable.Table`, it is handed the tanstack row. */
  onRowClick?: (event: React.MouseEvent<HTMLTableRowElement>, row: T) => void
}

/** A cell of a row of the table, as `@medusajs/ui` types its table. */
type CellOf<T extends DataTableRowData> = ReturnType<
  ReturnType<TableInstance<T>["getRowModel"]>["rows"][number]["getVisibleCells"]
>[number]

/** `flexRender` of `@tanstack/react-table`, so the plugin does not import the table at runtime. */
function render<P extends object>(content: unknown, props: P): ReactNode {
  return typeof content === "function" ? createElement(content as React.ComponentType<P>, props) : (content as ReactNode)
}

/** The nearest ancestor that scrolls vertically: Admin scrolls its content area, not the window. */
function scrollParent(node: HTMLElement | null): HTMLElement | null {
  for (let el = node?.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el)
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") return el
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement
}

/**
 * `DataTable.Table` of `@medusajs/ui`, with only the rows in view in the DOM.
 *
 * It keeps the look of the Medusa table (sortable headers, one cut line per cell with a tooltip)
 * and scrolls with the page, its header stuck to the top of it.
 *
 * The table is `total` rows tall from the start, so its scrollbar is the final one, while only the
 * rows in view are in the DOM, between two spacer rows. The rows come from `instance`, each with
 * its position as its id; a position whose row has not come yet shows a skeleton row. Once the
 * scroll settles, `onRange` reports the positions in view, for their pages to be read.
 * `onTopChange` says whether the first row is in view, not yet under the stuck header.
 */
export function VirtualLogTable<T extends DataTableRowData>({
  instance,
  total,
  widths = {},
  onRange,
  onTopChange,
  resetKey,
  footer,
}: {
  instance: TableInstance<T>
  /** How many rows the list has, loaded or not. */
  total: number
  /** Fixed column widths by column id; the rest share what is left. Fixed, so columns do not jump as rows scroll in and out. */
  widths?: Record<string, number | string>
  /** The first and last position in view, after the scroll settles. */
  onRange?: (first: number, last: number) => void
  /** Whether the first row is in view, on every change of it. */
  onTopChange?: (atTop: boolean) => void
  /** Another list: a new filter or order. The view goes back to the top of the table. */
  resetKey?: string
  footer?: ReactNode
}) {
  const container = useRef<HTMLDivElement>(null)
  const [scroller, setScroller] = useState<HTMLElement | null>(null)
  // Where the table starts inside the scrolling area: the histogram and the toolbar sit above it.
  const [margin, setMargin] = useState(0)

  useLayoutEffect(() => setScroller(scrollParent(container.current)), [])

  useLayoutEffect(() => {
    const el = container.current
    if (!el || !scroller) return
    const measure = () => {
      const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
      setMargin((prev) => (Math.abs(prev - top) < 1 ? prev : top))
    }
    measure()
    // Content above the table changes height: a banner appears, the histogram loads.
    const observer = new ResizeObserver(measure)
    for (let sibling = el.parentElement; sibling && sibling !== scroller; sibling = sibling.parentElement) observer.observe(sibling)
    return () => observer.disconnect()
  }, [scroller])

  useEffect(() => {
    if (!scroller || !onTopChange) return
    let last: boolean | undefined
    const check = () => {
      const atTop = scroller.scrollTop <= margin + 1
      if (atTop !== last) onTopChange((last = atTop))
    }
    check()
    scroller.addEventListener("scroll", check, { passive: true })
    return () => scroller.removeEventListener("scroll", check)
  }, [scroller, margin, onTopChange])

  const shownKey = useRef(resetKey)
  useLayoutEffect(() => {
    if (shownKey.current === resetKey) return
    shownKey.current = resetKey
    if (scroller && scroller.scrollTop > margin) scroller.scrollTop = margin
  }, [resetKey, scroller, margin])

  const byPosition = new Map(instance.getRowModel().rows.map((row) => [row.id, row]))
  const virtualizer = useVirtualizer({
    count: total,
    getScrollElement: () => scroller,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    scrollMargin: margin,
  })

  const items = virtualizer.getVirtualItems()
  const firstIndex = items.length ? items[0].index : 0
  const lastIndex = items.length ? items[items.length - 1].index : 0
  useEffect(() => {
    if (!onRange) return
    const timer = setTimeout(() => onRange(firstIndex, lastIndex), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [firstIndex, lastIndex, onRange])

  const offset = virtualizer.options.scrollMargin
  const before = items.length ? items[0].start - offset : 0
  const after = items.length ? virtualizer.getTotalSize() - (items[items.length - 1].end - offset) : 0
  const headers = instance.getHeaderGroups()
  const columnCount = headers[0]?.headers.length ?? 1

  return (
    <div ref={container} className="flex w-full flex-col">
      <div className="w-full border-y">
        <Table className="relative isolate w-full table-fixed">
          <Table.Header className="shadow-ui-border-base sticky inset-x-0 top-0 z-[1] w-full border-b-0 border-t-0 shadow-[0_1px_1px_0]">
            {headers.map((group) => (
              <Table.Row key={group.id} className="border-b-0">
                {group.headers.map((header) => {
                  const canSort = header.column.getCanSort()
                  const direction = header.column.getIsSorted()
                  const Icon = (direction || header.column.getFirstSortDir()) === "desc" ? ArrowDownMini : ArrowUpMini
                  const Wrapper = canSort ? "button" : "div"
                  return (
                    <Table.HeaderCell
                      key={header.id}
                      className="whitespace-nowrap"
                      style={{ width: widths[header.column.id] }}
                    >
                      <Wrapper
                        type={canSort ? "button" : undefined}
                        onClick={
                          canSort
                            ? // A click on the sorted column flips it. Tanstack would drop it, and the default order is the same column.
                              () => header.column.toggleSorting(direction ? direction === "asc" : undefined)
                            : undefined
                        }
                        className={clx("group flex w-fit cursor-default items-center gap-2", { "cursor-pointer": canSort })}
                      >
                        {render(header.column.columnDef.header, header.getContext())}
                        {canSort && (
                          <Icon
                            className={clx("text-ui-fg-muted opacity-0 transition-opacity group-hover:opacity-100", {
                              "text-ui-fg-subtle opacity-100": !!direction,
                            })}
                          />
                        )}
                      </Wrapper>
                    </Table.HeaderCell>
                  )
                })}
              </Table.Row>
            ))}
          </Table.Header>
          <Table.Body className="border-b-0 border-t-0">
            {before > 0 && <Spacer height={before} columns={columnCount} />}
            {items.map((item) => {
              const row = byPosition.get(String(item.index))
              if (!row)
                return (
                  <Table.Row key={item.key} data-index={item.index} className="hover:bg-ui-bg-base">
                    <td colSpan={columnCount} className="h-12 px-6 py-0">
                      <Skeleton className="h-4 w-full" />
                    </td>
                  </Table.Row>
                )
              return (
                <Table.Row
                  key={item.key}
                  data-index={item.index}
                  onClick={instance.onRowClick ? (e) => instance.onRowClick?.(e, row as unknown as T) : undefined}
                  className={clx("group/row last-of-type:border-b-0", { "cursor-pointer": !!instance.onRowClick })}
                >
                  {row.getVisibleCells().map((cell) => (
                    <Table.Cell key={cell.id} className="items-stretch truncate whitespace-nowrap">
                      <TruncatedCell cell={cell} />
                    </Table.Cell>
                  ))}
                </Table.Row>
              )
            })}
            {after > 0 && <Spacer height={after} columns={columnCount} />}
          </Table.Body>
        </Table>
      </div>
      {footer}
    </div>
  )
}

/** The rows that are not rendered, as one empty row of their height. */
const Spacer = ({ height, columns }: { height: number; columns: number }) => (
  <tr aria-hidden style={{ height }}>
    <td colSpan={columns} className="p-0" />
  </tr>
)

/** One line, cut, with the whole text in a tooltip when it does not fit, as `DataTable.Table` does. */
function TruncatedCell<T extends DataTableRowData>({ cell }: { cell: CellOf<T> }) {
  const ref = useRef<HTMLDivElement>(null)
  const [state, setState] = useState({ overflow: false, text: "" })
  const check = () => {
    const el = ref.current
    if (el) setState({ overflow: el.scrollWidth > el.clientWidth, text: el.textContent ?? "" })
  }
  return (
    <Tooltip content={state.text} hidden={!state.overflow} className="max-w-[360px] break-words">
      <div ref={ref} className="truncate" onMouseEnter={check}>
        {render(cell.column.columnDef.cell, cell.getContext())}
      </div>
    </Tooltip>
  )
}

/** The table while the first page loads, the same skeleton `DataTable.Table` shows. */
export const VirtualLogTableSkeleton = ({ rows = 10 }: { rows?: number }) => (
  <div className="flex flex-col divide-y border-y">
    <Skeleton className="h-12 w-full rounded-none" />
    {Array.from({ length: rows }, (_, i) => (
      <Skeleton key={i} className="h-12 w-full rounded-none" />
    ))}
  </div>
)
