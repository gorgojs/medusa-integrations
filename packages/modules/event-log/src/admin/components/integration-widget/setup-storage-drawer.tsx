import { ArrowUpRightOnBox } from "@medusajs/icons"
import { Button, CodeBlock, Drawer, Heading, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { STORAGES_DOCS_URL } from "../event-log/storages-drawer"
import { EXAMPLE_CONFIG } from "../event-log/storages"

/** A numbered step: a round number and what to do. */
const Step = ({ n, children }: { n: number; children: string }) => (
  <li className="flex items-start gap-x-3">
    <span className="bg-ui-bg-subtle border-ui-border-base txt-compact-xsmall-plus text-ui-fg-subtle flex size-5 shrink-0 items-center justify-center rounded-full border">
      {n}
    </span>
    <Text size="small" className="text-ui-fg-base">
      {children}
    </Text>
  </li>
)

/**
 * What to do when the module has no storage, opened from the section on an integration's page: what
 * a storage is, the two to choose from, the lines for medusa-config.ts and the guide.
 */
export const SetupStorageDrawer = ({ open, onOpenChange, name }: { open: boolean; onOpenChange: (open: boolean) => void; name: string }) => {
  const { t } = useTranslation()
  const k = "eventLog.widget.setupStorage"
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading>{t(`${k}.title`)}</Heading>
          </Drawer.Title>
          <Drawer.Description className="sr-only">{t(`${k}.intro`, { name })}</Drawer.Description>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-y-4 overflow-y-auto">
          <Text size="small" className="text-ui-fg-base">
            {t(`${k}.intro`, { name })}
          </Text>
          <Text size="small" className="text-ui-fg-subtle">
            {t(`${k}.explain`)}
          </Text>
          <Text size="small" weight="plus" className="text-ui-fg-base">
            {t(`${k}.free`)}
          </Text>
          <Heading level="h3">{t(`${k}.choose`)}</Heading>
          <ol className="flex flex-col gap-y-3">
            <Step n={1}>{t(`${k}.memory`)}</Step>
            <Step n={2}>{t(`${k}.victorialogs`)}</Step>
          </ol>
          <CodeBlock snippets={[{ label: "medusa-config.ts", language: "tsx", code: EXAMPLE_CONFIG, hideLineNumbers: true }]}>
            <CodeBlock.Body />
          </CodeBlock>
          <ol start={3} className="flex flex-col gap-y-3">
            <Step n={3}>{t(`${k}.restart`, { name })}</Step>
          </ol>
        </Drawer.Body>
        <Drawer.Footer>
          <Drawer.Close asChild>
            <Button size="small" variant="secondary">
              {t(`${k}.close`)}
            </Button>
          </Drawer.Close>
          <Button size="small" asChild>
            <a href={STORAGES_DOCS_URL} target="_blank" rel="noopener noreferrer">
              {t(`${k}.guide`)}
              <ArrowUpRightOnBox />
            </a>
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}
