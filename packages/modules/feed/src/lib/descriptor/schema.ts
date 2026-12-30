import { z } from "@medusajs/deps/zod"
import { MedusaError } from "@medusajs/framework/utils"

import type { FeedOptionDef } from "../../types/option"

type Options = Record<string, FeedOptionDef>
type Values = Record<string, unknown>

export const CURRENCY_CODE_PATTERN = /^[a-z]{3}$/

const optionSchema = (option: FeedOptionDef): z.ZodType => {
  switch (option.type) {
    case "string": {
      let schema = z.string()
      if (option.minLength !== undefined) schema = schema.min(option.minLength)
      if (option.maxLength !== undefined) schema = schema.max(option.maxLength)
      if (option.pattern !== undefined) schema = schema.regex(new RegExp(option.pattern))
      return schema
    }
    case "url":
      return option.protocols?.length
        ? z.url({ protocol: new RegExp(`^(?:${option.protocols.join("|")})$`) })
        : z.url()
    case "number": {
      let schema = z.number()
      if (option.int) schema = schema.int()
      if (option.min !== undefined) schema = schema.min(option.min)
      if (option.max !== undefined) schema = schema.max(option.max)
      return schema
    }
    case "boolean":
      return z.boolean()
    case "enum":
      return z.literal([...option.values] as string[])
    case "entity":
      return option.entity === "currency"
        ? z.string().regex(CURRENCY_CODE_PATTERN)
        : z.string()
  }
}

const isEmpty = (value: unknown) => value === undefined || value === null || value === ""

const invalid = (problems: string[]) =>
  new MedusaError(
    MedusaError.Types.INVALID_DATA,
    `Settings invalid: ${problems.join("; ")}`
  )

/** Checks the values that are filled in, each against its option. */
const checkFilled = (options: Options, values: Values): Values => {
  const checked: Values = {}
  const problems: string[] = []
  for (const [key, option] of Object.entries(options)) {
    if (isEmpty(values[key])) {
      continue
    }
    const parsed = optionSchema(option).safeParse(values[key])
    if (parsed.success) {
      checked[key] = parsed.data
    } else {
      problems.push(`${key}: ${parsed.error.issues.map((issue) => issue.message).join(", ")}`)
    }
  }
  if (problems.length) {
    throw invalid(problems)
  }
  return checked
}

/**
 * The settings a feed is generated with: checked, with the defaults filled in.
 * Throws `INVALID_DATA` for a wrong value or a missing required one.
 */
export const parseFeedSettings = (
  options: Options,
  values: Values | null | undefined
): Values => {
  const settings = checkFilled(options, values ?? {})
  const missing: string[] = []
  for (const [key, option] of Object.entries(options)) {
    if (key in settings) {
      continue
    }
    if ("default" in option && option.default !== undefined) {
      settings[key] = option.default
    } else if (option.required) {
      missing.push(key)
    }
  }
  if (missing.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Settings incomplete: ${missing.join(", ")}`
    )
  }
  return settings
}

/**
 * Checks settings before they are stored. Required ones may still be missing,
 * so a feed can be filled in step by step.
 */
export const validateFeedSettingsDraft = (options: Options, values: Values): Values => {
  const unknown = Object.keys(values).filter((key) => !Object.keys(options).includes(key))
  if (unknown.length) {
    throw invalid(unknown.map((key) => `${key}: unknown setting`))
  }
  return checkFilled(options, values)
}
