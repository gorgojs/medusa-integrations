import { Input, Text } from "@medusajs/ui"

export const FileNameInput = ({
  id,
  value,
  extension,
  invalid,
  onChange,
}: {
  id: string
  value: string
  extension: string
  invalid: boolean
  onChange: (value: string) => void
}) => (
  <div className="flex items-center gap-x-2">
    <div className="flex-1">
      <Input
        id={id}
        value={value}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
    <Text size="small" className="text-ui-fg-muted">
      .{extension}
    </Text>
  </div>
)
