import { clx } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { LEVEL_TEXT } from "./colors"

/** The level as coloured monospace text: Info green, Warning orange, Error red, Debug grey. */
export const LevelText = ({ level, className }: { level: string; className?: string }) => {
  const { t } = useTranslation()
  return (
    <span className={clx("txt-compact-xsmall-plus font-mono", LEVEL_TEXT[level] ?? "text-ui-fg-subtle", className)}>
      {t(`eventLog.levels.${level}`, { defaultValue: level })}
    </span>
  )
}
