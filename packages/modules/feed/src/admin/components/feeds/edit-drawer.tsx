import { Button, Drawer, Heading } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

export const EditDrawer = ({
  title,
  open,
  onClose,
  onSave,
  canSave = true,
  isSaving,
  children,
}: {
  title: string
  open: boolean
  onClose: () => void
  onSave: () => void
  canSave?: boolean
  isSaving: boolean
  children: React.ReactNode
}) => {
  const { t } = useTranslation("gorgo")
  return (
    <Drawer open={open} onOpenChange={(next) => !next && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading>{title}</Heading>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="overflow-y-auto">
          <div className="flex flex-col gap-y-4">{children}</div>
        </Drawer.Body>
        <Drawer.Footer>
          <Drawer.Close asChild>
            <Button size="small" variant="secondary">
              {t("feed.actions.cancel")}
            </Button>
          </Drawer.Close>
          <Button size="small" onClick={onSave} disabled={!canSave} isLoading={isSaving}>
            {t("feed.actions.save")}
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}
