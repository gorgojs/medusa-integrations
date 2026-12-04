import { z } from "@medusajs/deps/zod"
import type { I18nKey } from "./meta"
import type { OptionDef, Settings } from "./option"
import { optionToZod } from "./build-zod"
import { defineEvents, type EventCatalog, type EventTranslations } from "@gorgo/event-logger"
import type { IntegrationLayouts, CategoryKind, TestConnectionContext, TestConnectionResult } from "../../../types"

export { z }
export type { CategoryKind, TestConnectionContext, TestConnectionResult }
export type { OptionDef, OptionValidateContext, OptionValue, Settings } from "./option"

/** One configuration section — references options by id from the descriptor's catalog. */
export type IntegrationSection = {
  id: string
  /** i18n key for the section title (resolved admin-side). */
  title: I18nKey
  /** Ordered option ids drawn into this section's auto-generated card/drawer. */
  options: readonly string[]
  /**
   * Which column to render this section in (two-column layout). Defaults to `"main"`. Values are
   * added in minor releases and removed or renamed only in major ones.
   */
  column?: "main" | "side"
}

/** Issue raised by the cross-section `validate` rule. */
export type IntegrationValidateIssue = { path?: (string | number)[]; message: string }
export type IntegrationValidateContext = { addIssue: (issue: IntegrationValidateIssue) => void }

type DescriptorBase = {
  /** Category — which Medusa module this integration configures (payment, fulfillment, …). */
  category: CategoryKind
  displayName: I18nKey
  description?: I18nKey
  icon?: string
  docsUrl?: string
  preferredLayoutId?: IntegrationLayouts
  /**
   * The events the integration writes to its journal, so Admin can name them, translate their
   * messages, render their attributes and filter on the ones marked `facet`. Optional: an event
   * missing here is still stored and shown as written. Read by `@gorgo/medusa-event-log` when installed.
   */
  events?: EventCatalog
  /**
   * Texts the catalog's keys point at, `{ en: {...}, ru: {...} }` as in Admin's i18n JSON, for
   * readers outside Admin such as Gorgo's cloud. Registered with the catalog when the module loads.
   */
  translations?: EventTranslations
}

type CrossSectionRules = {
  /**
   * Rules that span MORE THAN ONE section. Evaluated only during full (activation)
   * validation, against the assembled config. Intra-option rules belong on that option's
   * own `validate` so they also run when the option is saved.
   */
  validate?: (full: Record<string, unknown>, ctx: IntegrationValidateContext) => void
}

/** What `defineIntegration` returns (and what a provider's `descriptor` getter returns). */
export type IntegrationDescriptorInput = DescriptorBase &
  CrossSectionRules & {
    /** Flat catalog: single source of truth for every option (type/validation/UI/secret). */
    options: Record<string, OptionDef>
    /** Composed from `options` by `defineIntegration` — for `z.infer`, defaults, full validation. */
    optionsSchema: z.ZodType<any>
    sections: readonly IntegrationSection[]
    /** Optional connection check; runs against the resolved options. Omit if unsupported. */
    testConnection?(ctx: TestConnectionContext): Promise<TestConnectionResult>
  }

export type IntegrationDescriptor = IntegrationDescriptorInput & {
  /** Stamped by the registry from the provider's `static identifier`. */
  identifier: string
  /** Stamped from the registration id: `default` for a registration without one. */
  instanceId?: string
}

/**
 * Declare an integration's configuration as a flat option catalog plus sections that
 * reference option ids. The composed `optionsSchema` (for `z.infer` + defaults + full
 * validation) is built automatically:
 *
 *   const descriptor = defineIntegration({ category, displayName, options: {...}, sections: [...] })
 *   type Settings = z.infer<typeof descriptor.optionsSchema>
 */
export function defineIntegration<const O extends Record<string, OptionDef>>(
  input: DescriptorBase &
    CrossSectionRules & {
      options: O
      sections: readonly IntegrationSection[]
      /** Connection check with fully-typed, resolved options. */
      testConnection?(ctx: { options: Settings<O> }): Promise<TestConnectionResult>
    }
): DescriptorBase &
  CrossSectionRules & {
    options: O
    optionsSchema: z.ZodType<Settings<O>>
    sections: readonly IntegrationSection[]
    testConnection?(ctx: TestConnectionContext): Promise<TestConnectionResult>
  } {
  // Fail fast: every section option id must exist in the catalog.
  for (const section of input.sections) {
    for (const id of section.options) {
      if (!Object.prototype.hasOwnProperty.call(input.options, id)) {
        throw new Error(`Section "${section.id}" references unknown option "${id}"`)
      }
    }
  }
  // Fail fast: an enum's values must be all strings or all numbers. A `<Select>` submits the
  // picked value as a string, and with a mixed set there is no way to tell whether "1" means
  // the number 1 or the string "1".
  for (const [id, def] of Object.entries(input.options)) {
    if (def.type !== "enum") continue
    const kinds = new Set(def.values.map((v) => typeof v))
    if (kinds.size > 1) {
      throw new Error(
        `Option "${id}" mixes ${[...kinds].sort().join(" and ")} enum values. ` +
          `Use either all strings or all numbers.`
      )
    }
  }
  if (input.events) defineEvents(input.events)
  const shape: Record<string, z.ZodType> = {}
  for (const [id, def] of Object.entries(input.options)) shape[id] = optionToZod(def)
  const optionsSchema = z.object(shape) as unknown as z.ZodType<Settings<O>>
  return { ...input, optionsSchema }
}
