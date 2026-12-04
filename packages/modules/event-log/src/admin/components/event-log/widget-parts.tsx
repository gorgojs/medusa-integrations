import { ChevronRightMini } from "@medusajs/icons"
import { Skeleton, Text, clx } from "@medusajs/ui"
import type { ReactNode } from "react"
import { LevelText } from "./level-text"

/**
 * Parts of the journal's sections on other pages: the integration's page and the order's page. A list
 * of the latest events, each opening its card, and in place of the list what happened and what to do.
 */

/** In place of the events: an icon, what happened, why, and what to do about it. */
export const EmptyState = ({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode
  title: string
  description: string
  children?: ReactNode
}) => (
  <div className="flex flex-col items-center gap-y-2 px-6 py-8 text-center">
    <div className="bg-ui-bg-component text-ui-fg-subtle mb-1 flex size-10 items-center justify-center rounded-lg">{icon}</div>
    <Text size="small" leading="compact" weight="plus" className="text-ui-fg-base">
      {title}
    </Text>
    <Text size="small" className="text-ui-fg-subtle">
      {description}
    </Text>
    {children && <div className="flex items-center gap-x-2 pt-2">{children}</div>}
  </div>
)

/**
 * One event, a button that opens its card: name and time, then level and message. `source` names who
 * wrote it, where events of several sources share the list, as on the order's page.
 */
export const EventRow = ({
  label,
  time,
  level,
  message,
  source,
  fresh = false,
  onOpen,
}: {
  label: string
  time: string
  level: string
  message: string
  source?: string
  fresh?: boolean
  onOpen: () => void
}) => (
  <li>
    <button
      type="button"
      onClick={onOpen}
      className={clx(
        "flex w-full min-w-0 items-center gap-x-2 rounded-md px-2 py-1.5 text-left outline-none transition-colors",
        "focus-visible:shadow-borders-focus",
        fresh ? "bg-ui-tag-green-bg" : "hover:bg-ui-bg-base-hover"
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-y-0.5">
        <div className="flex items-center gap-x-2">
          <Text size="small" leading="compact" weight="plus" className="text-ui-fg-base min-w-0 flex-1 truncate">
            {label}
          </Text>
          <Text size="small" leading="compact" className="text-ui-fg-subtle shrink-0 tabular-nums">
            {time}
          </Text>
        </div>
        <div className="flex items-center gap-x-2">
          <LevelText level={level} className="shrink-0 leading-5" />
          {source && (
            <Text size="small" leading="compact" className="text-ui-fg-muted shrink-0">
              {source}
            </Text>
          )}
          <Text size="small" leading="compact" className="text-ui-fg-subtle min-w-0 flex-1 truncate" title={message}>
            {message}
          </Text>
        </div>
      </div>
      <ChevronRightMini className="text-ui-fg-muted shrink-0" />
    </button>
  </li>
)

/** While the first page loads: `rows` events, and the strip of counts above them when there is one. */
export const Loading = ({ rows, strip = false }: { rows: number; strip?: boolean }) => (
  <>
    {strip && (
      <div className="bg-ui-bg-subtle px-6 py-3">
        <Skeleton className="h-5 w-48" />
      </div>
    )}
    <div className="flex flex-col gap-y-4 px-6 py-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex flex-col gap-y-1.5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-64" />
        </div>
      ))}
    </div>
  </>
)
