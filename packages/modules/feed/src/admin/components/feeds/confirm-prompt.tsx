import { Prompt } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

export const ConfirmPrompt = ({
  open,
  onClose,
  description,
  action,
  onConfirm,
}: {
  open: boolean
  onClose: () => void
  description: string
  action: string
  onConfirm: () => void
}) => {
  const { t } = useTranslation("gorgo")
  return (
    <Prompt open={open} onOpenChange={(next) => !next && onClose()}>
      <Prompt.Content>
        <Prompt.Header>
          <Prompt.Title>{t("feed.prompts.title")}</Prompt.Title>
          <Prompt.Description>{description}</Prompt.Description>
        </Prompt.Header>
        <Prompt.Footer>
          <Prompt.Cancel>{t("feed.actions.cancel")}</Prompt.Cancel>
          <Prompt.Action onClick={onConfirm}>{action}</Prompt.Action>
        </Prompt.Footer>
      </Prompt.Content>
    </Prompt>
  )
}
