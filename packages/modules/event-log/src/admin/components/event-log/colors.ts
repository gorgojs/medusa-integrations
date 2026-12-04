type BadgeColor = "green" | "orange" | "red" | "grey"

export const LEVEL_COLOR: Record<string, BadgeColor> = {
  info: "grey",
  warn: "orange",
  error: "red",
}

/** Dot classes for the same levels, where a badge would be too wide. */
export const LEVEL_DOT: Record<string, string> = {
  info: "bg-ui-tag-neutral-icon",
  warn: "bg-ui-tag-orange-icon",
  error: "bg-ui-tag-red-icon",
}

export const STATUS_COLOR: Record<string, BadgeColor> = {
  succeeded: "green",
  partial: "orange",
  failed: "red",
}

/** Dot classes for how a run ended, so a finished run reads green, amber or red in a timeline. */
export const STATUS_DOT: Record<string, string> = {
  succeeded: "bg-ui-tag-green-icon",
  partial: "bg-ui-tag-orange-icon",
  failed: "bg-ui-tag-red-icon",
}

/** Text classes of the level as the table and the card write it: coloured monospace, as in the integration page. */
export const LEVEL_TEXT: Record<string, string> = {
  debug: "text-ui-fg-muted",
  info: "text-ui-tag-green-text",
  warn: "text-ui-tag-orange-text",
  error: "text-ui-tag-red-text",
}

/** Bar classes of the volume chart, bottom to top. */
export const LEVEL_BAR: [level: string, className: string][] = [
  ["debug", "bg-ui-tag-neutral-icon"],
  ["info", "bg-ui-tag-green-icon"],
  ["warn", "bg-ui-tag-orange-icon"],
  ["error", "bg-ui-tag-red-icon"],
]
