import { ArrowUpRightOnBox } from "@medusajs/icons"
import { Button, Text, clx } from "@medusajs/ui"
import type { LogNotice } from "../../../types"

/** Errors and warnings are tinted like an `Alert`, info sits on the neutral background. */
const SURFACE: Record<LogNotice["level"], string> = {
  error: "bg-ui-tag-red-bg border-ui-tag-red-border",
  warning: "bg-ui-tag-orange-bg border-ui-tag-orange-border",
  info: "bg-ui-bg-subtle border-ui-border-base",
}

const SQUARE: Record<LogNotice["level"], string> = {
  error: "bg-ui-tag-red-icon",
  warning: "bg-ui-tag-orange-icon",
  info: "bg-ui-tag-neutral-icon",
}

export type NoticeBannerProps = {
  level: LogNotice["level"]
  title: string
  description?: string
  action?: { label: string; href: string }
}

/**
 * A storage's notice as a plate: the state, what it means, and the one link that fixes it. Drawn
 * like the license summary on an integration's page, so the two read as one family.
 */
export const NoticeBanner = ({ level, title, description, action }: NoticeBannerProps) => (
  <div className={clx("flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-4 py-3", SURFACE[level])}>
    <div className="flex min-w-0 flex-1 flex-col gap-y-0.5">
      <div className="flex items-center gap-x-1">
        <span role="presentation" className="flex h-5 w-[15px] shrink-0 items-center justify-center">
          <span className={clx("size-2 rounded-sm", SQUARE[level])} />
        </span>
        <Text size="small" leading="compact" weight="plus" className="text-ui-fg-base">
          {title}
        </Text>
      </div>
      {description && (
        <Text size="small" className="text-ui-fg-subtle">
          {description}
        </Text>
      )}
    </div>
    {action && (
      <Button size="small" variant="secondary" className="shrink-0" asChild>
        <a href={action.href} target="_blank" rel="noopener noreferrer">
          {action.label}
          <ArrowUpRightOnBox />
        </a>
      </Button>
    )}
  </div>
)
