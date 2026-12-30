import { Input, Switch } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import type { FeedOptionDef } from "../../../types/option"
import { useStoreEntities } from "../../hooks/use-store-entities"
import { ChoiceSelect } from "./choice-select"

/** The input of one setting, chosen by the type its format declares. */
export const SettingInput = ({
  id,
  option,
  value,
  onChange,
}: {
  id: string
  option: FeedOptionDef
  value: string | boolean
  onChange: (value: string | boolean) => void
}) => {
  const { t } = useTranslation("gorgo")
  const entities = useStoreEntities()
  const placeholder = option.placeholder && t(option.placeholder)
  const clearLabel = option.required ? undefined : t("feed.placeholders.none")

  switch (option.type) {
    case "boolean":
      return <Switch id={id} checked={value === true} onCheckedChange={onChange} />
    case "enum": {
      const labels = option.valueLabels as Record<string, string> | undefined
      return (
        <ChoiceSelect
          id={id}
          value={String(value)}
          placeholder={placeholder ?? t("feed.placeholders.enum")}
          clearLabel={option.default === undefined ? clearLabel : undefined}
          choices={option.values.map((item) => ({
            value: String(item),
            label: labels?.[item] ? t(labels[item]) : String(item),
          }))}
          onChange={onChange}
        />
      )
    }
    case "entity":
      return (
        <ChoiceSelect
          id={id}
          value={String(value)}
          placeholder={placeholder ?? t(`feed.placeholders.${option.entity}`)}
          clearLabel={clearLabel}
          choices={entities[option.entity]}
          onChange={onChange}
        />
      )
    default:
      return (
        <Input
          id={id}
          value={String(value)}
          placeholder={placeholder}
          inputMode={option.type === "number" ? "decimal" : undefined}
          maxLength={option.type === "string" ? option.maxLength : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      )
  }
}
