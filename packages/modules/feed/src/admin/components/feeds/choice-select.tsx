import { Select } from "@medusajs/ui"

import type { EntityChoice } from "../../hooks/use-store-entities"

/** The select has no empty value of its own, so clearing is an item. */
const NONE = "__none__"

export const ChoiceSelect = ({
  id,
  value,
  choices,
  placeholder,
  clearLabel,
  onChange,
}: {
  id: string
  value: string
  choices: EntityChoice[]
  placeholder?: string
  /** Lets the value be cleared, under this label. */
  clearLabel?: string
  onChange: (value: string) => void
}) => {
  // A saved value the list no longer has stays selected.
  const items =
    value && !choices.some((choice) => choice.value === value)
      ? [...choices, { value, label: value }]
      : choices

  return (
    <Select value={value} onValueChange={(next) => onChange(next === NONE ? "" : next)}>
      <Select.Trigger id={id}>
        <Select.Value placeholder={placeholder} />
      </Select.Trigger>
      <Select.Content>
        {clearLabel && value && <Select.Item value={NONE}>{clearLabel}</Select.Item>}
        {items.map((choice) => (
          <Select.Item key={choice.value} value={choice.value}>
            {choice.label}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  )
}
