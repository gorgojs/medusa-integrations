import {
  DEFAULT_FEED_SCHEDULE,
  FEED_SCHEDULES,
  FILE_NAME_MAX,
  FILE_NAME_PATTERN,
} from "../../types/feed"
import type { FeedEntityOption, FeedOptionDef } from "../../types/option"
import type { FeedDescriptor, FeedSection } from "../../types/provider"
import { CURRENCY_CODE_PATTERN } from "./schema"

/** Fields of the feed itself, which a linked feed also takes from its integration. */
export const linkedFeedOptions = {
  file_name: {
    type: "string",
    required: true,
    maxLength: FILE_NAME_MAX,
    pattern: FILE_NAME_PATTERN.source,
    label: "feed.fields.fileName",
    hint: "feed.hints.fileName",
  },
  schedule: {
    type: "enum",
    values: FEED_SCHEDULES,
    valueLabels: Object.fromEntries(
      FEED_SCHEDULES.map((minutes) => [minutes, `feed.schedules.${minutes}`])
    ) as Record<(typeof FEED_SCHEDULES)[number], string>,
    default: DEFAULT_FEED_SCHEDULE,
    label: "feed.fields.schedule",
    hint: "feed.hints.schedule",
  },
} satisfies Record<string, FeedOptionDef>

export const linkedFeedSection = {
  id: "feed-file",
  title: "feed.sections.file",
  column: "side",
  options: ["file_name", "schedule"],
} satisfies FeedSection

type IntegrationOption<D> = D extends FeedEntityOption
  ? Omit<D, "type" | "entity"> & { type: "string"; pattern?: string; placeholder: string }
  : D

/** What to type where the Integration Module cannot offer a list. */
const ENTITY_PLACEHOLDERS: Record<FeedEntityOption["entity"], string> = {
  sales_channel: "feed.placeholders.salesChannelId",
  currency: "feed.placeholders.currencyCode",
}

/** The Integration Module has no `entity` field yet, so there it is entered as text. */
const toIntegrationOption = (option: FeedOptionDef) => {
  if (option.type !== "entity") {
    return option
  }
  const { entity, ...rest } = option
  return {
    placeholder: ENTITY_PLACEHOLDERS[entity],
    ...rest,
    type: "string" as const,
    ...(entity === "currency" && { pattern: CURRENCY_CODE_PATTERN.source }),
  }
}

/**
 * The input of `defineIntegration` for a format that is also registered in the
 * Integration Module: `defineIntegration(toIntegrationDescriptor(descriptor))`.
 */
export const toIntegrationDescriptor = <const D extends FeedDescriptor>(descriptor: D) => ({
  category: "feed" as const,
  displayName: descriptor.displayName,
  ...(descriptor.description && { description: descriptor.description }),
  ...(descriptor.icon && { icon: descriptor.icon }),
  options: {
    ...linkedFeedOptions,
    ...(Object.fromEntries(
      Object.entries(descriptor.options).map(([key, option]) => [
        key,
        toIntegrationOption(option),
      ])
    ) as { [K in keyof D["options"]]: IntegrationOption<D["options"][K]> }),
  },
  sections: [linkedFeedSection, ...descriptor.sections] as FeedSection[],
})

/** Separates the feed's own fields from the provider's settings in an integration's values. */
export const splitLinkedSettings = (values: Record<string, unknown>) => {
  const { file_name, schedule, ...settings } = values
  return {
    file_name: file_name as string,
    schedule: (schedule as number | undefined) ?? DEFAULT_FEED_SCHEDULE,
    settings,
  }
}
