import { Text } from "@medusajs/ui"
import type { ReactNode } from "react"

/**
 * A Medusa-admin section row: label on the left, value on the right. A value without spaces, such as an
 * ID or a URL, breaks wherever it has to instead of running out of the section.
 */
export const SectionRow = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="text-ui-fg-subtle grid grid-cols-2 px-6 py-4 [overflow-wrap:anywhere]">
    <Text size="small" weight="plus" leading="compact">
      {label}
    </Text>
    <div className="flex items-center gap-x-2">{children}</div>
  </div>
)
