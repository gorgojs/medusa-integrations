import { Text, Tooltip } from "@medusajs/ui"

import { useDate } from "../../hooks/use-date"

/** How long ago something happened, with the exact time in a tooltip. */
export const DateText = ({ date }: { date: string | null | undefined }) => {
  const { relative, full } = useDate()
  if (!date) {
    return <span className="text-ui-fg-muted">-</span>
  }
  return (
    <Tooltip content={full(date)}>
      <Text as="span" size="small" leading="compact">
        {relative(date)}
      </Text>
    </Tooltip>
  )
}
