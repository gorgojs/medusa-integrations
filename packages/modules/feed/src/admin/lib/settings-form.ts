import type { FeedOptionDef } from "../../types/option"

type Options = Record<string, FeedOptionDef>
type Settings = Record<string, unknown>

/** What the inputs hold: text for everything but a switch. */
export type FormValues = Record<string, string | boolean>

const isEmpty = (value: unknown) => value === undefined || value === null || value === ""

/** The stored value of a setting, or its default. */
export const effectiveValue = (option: FeedOptionDef, stored: unknown): unknown =>
  isEmpty(stored) && "default" in option ? option.default : stored

export const toFormValues = (options: Options, stored: Settings | null | undefined): FormValues =>
  Object.fromEntries(
    Object.entries(options).map(([key, option]) => {
      const value = effectiveValue(option, stored?.[key])
      return [key, option.type === "boolean" ? value === true : String(value ?? "")]
    })
  )

const toSetting = (option: FeedOptionDef, value: string | boolean): unknown => {
  if (typeof value === "boolean") {
    return value
  }
  const text = value.trim()
  switch (option.type) {
    case "number":
      return Number.isNaN(Number(text)) ? text : Number(text)
    case "enum":
      return (option.values as readonly (string | number)[]).find((item) => String(item) === text)
    default:
      return text
  }
}

/** The settings to save. The API replaces them as a whole, so every filled in one is sent. */
export const toSettings = (options: Options, form: FormValues): Settings =>
  Object.fromEntries(
    Object.entries(options).flatMap(([key, option]) => {
      const value = form[key]
      return value === undefined || (typeof value === "string" && !value.trim())
        ? []
        : [[key, toSetting(option, value)]]
    })
  )

/** The options of a section to show, with the ones whose condition is not met left out. */
export const visibleOptions = (
  options: Options,
  ids: readonly string[],
  form: FormValues
): string[] =>
  ids.filter((id) => {
    const option = options[id]
    if (!option) {
      return false
    }
    const { visibleWhen } = option
    return !visibleWhen || String(form[visibleWhen.field]) === String(visibleWhen.equals)
  })

/** Required settings without which the feed is not generated. */
export const missingOptions = (options: Options, stored: Settings | null | undefined): string[] =>
  Object.entries(options).flatMap(([key, option]) =>
    option.required && isEmpty(effectiveValue(option, stored?.[key])) ? [key] : []
  )
