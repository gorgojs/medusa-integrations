import { Hint, Label } from "@medusajs/ui"

export const Field = ({
  id,
  label,
  hint,
  invalid,
  children,
}: {
  id: string
  label: string
  hint?: string
  /** Shows the hint as the reason the value is refused. */
  invalid?: boolean
  children: React.ReactNode
}) => (
  <div className="flex flex-col gap-y-2">
    <Label htmlFor={id} size="small">
      {label}
    </Label>
    {children}
    {hint && <Hint variant={invalid ? "error" : "info"}>{hint}</Hint>}
  </div>
)
