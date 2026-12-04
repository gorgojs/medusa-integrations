import { ArrowUpRightMini } from "@medusajs/icons"
import { Badge, Copy, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { ReactElement } from "react"
import { Link } from "react-router-dom"
import type { EventAttributeDef, EventAttributeType, EventEntityKind } from "../../../lib/journal/event-catalog"
import { useLogDuration } from "../../lib/event-log"
import { codeLabel, useTranslate } from "../../lib/log-schema"

/** Where Admin shows each entity an `entity` attribute can point to. */
const ENTITY_PATH: Record<EventEntityKind, string> = {
  order: "/orders",
  product: "/products",
  customer: "/customers",
  collection: "/collections",
  category: "/categories",
  region: "/settings/regions",
  sales_channel: "/settings/sales-channels",
  stock_location: "/settings/locations",
}

const BYTE_UNITS = ["byte", "kilobyte", "megabyte", "gigabyte"] as const

const Code = ({ children }: { children: string }) => (
  <Badge size="2xsmall" color="grey" className="font-mono [overflow-wrap:anywhere]">
    {children}
  </Badge>
)

const Json = ({ value }: { value: unknown }) => (
  <pre className="bg-ui-bg-subtle text-ui-fg-base txt-compact-xsmall overflow-x-auto whitespace-pre-wrap rounded-md p-2 font-mono [overflow-wrap:anywhere]">
    {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
  </pre>
)

/** Attributes that hold an id, by their key: `payment_id`, `session_id`, `id`. */
const ID_KEY = /(^|_)id$/

const WithCopy = ({ value, children }: { value: string; children: ReactElement }) => (
  <span className="inline-flex max-w-full items-center gap-x-1">
    {children}
    <Copy content={value} className="text-ui-fg-muted shrink-0" />
  </span>
)

/**
 * One attribute value, drawn by the type its catalog declares. A value of an unexpected shape, or
 * an attribute nobody declared, is still shown: as text if it is a scalar, as JSON otherwise. A link
 * to a Medusa entity carries ↗, unlike the links in the card that filter the table; ids can be
 * copied.
 */
export const AttributeValue = ({ value, def, attrKey }: { value: unknown; def?: EventAttributeDef; attrKey?: string }) => {
  const { i18n } = useTranslation()
  const t = useTranslate()
  const duration = useLogDuration()
  const number = (n: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(i18n.language, options).format(n)

  const render = (item: unknown, type: EventAttributeType | undefined): ReactElement => {
    if (attrKey && ID_KEY.test(attrKey) && type !== "entity" && (typeof item === "string" || typeof item === "number")) {
      return (
        <WithCopy value={String(item)}>
          <span className="font-mono" style={{ overflowWrap: "anywhere" }}>
            {String(item)}
          </span>
        </WithCopy>
      )
    }
    switch (type) {
      case "count":
      case "number":
        if (typeof item === "number") return <>{number(item)}</>
        break
      case "duration":
        if (typeof item === "number") return <>{duration(item)}</>
        break
      case "bytes":
        if (typeof item === "number") {
          let size = item
          let unit = 0
          while (size >= 1024 && unit < BYTE_UNITS.length - 1) {
            size /= 1024
            unit += 1
          }
          return (
            <>{number(size, { style: "unit", unit: BYTE_UNITS[unit], unitDisplay: "short", maximumFractionDigits: 1 })}</>
          )
        }
        break
      case "boolean":
        if (typeof item === "boolean") return <>{t(`eventLog.boolean.${item}`)}</>
        break
      case "code":
        if (typeof item === "string" || typeof item === "number") {
          // A known value reads as words; an unknown one keeps the code look.
          return def?.values?.[String(item)] ? <>{codeLabel(t, item, def)}</> : <Code>{String(item)}</Code>
        }
        break
      case "entity":
        if (typeof item === "string" && def?.entity) {
          return (
            <WithCopy value={item}>
              <Link
                to={`${ENTITY_PATH[def.entity]}/${encodeURIComponent(item)}`}
                className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover inline-flex items-center gap-x-0.5 font-mono"
                style={{ overflowWrap: "anywhere" }}
              >
                {item}
                <ArrowUpRightMini className="shrink-0" />
              </Link>
            </WithCopy>
          )
        }
        break
      case "url":
        if (typeof item === "string" && /^https?:\/\//i.test(item)) {
          return (
            <a
              href={item}
              target="_blank"
              rel="noreferrer noopener"
              className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover [overflow-wrap:anywhere]"
            >
              {item}
            </a>
          )
        }
        break
      case "text":
        if (typeof item === "string") {
          return (
            <Text size="small" leading="compact" className="whitespace-pre-wrap [overflow-wrap:anywhere]">
              {item}
            </Text>
          )
        }
        break
      case "json":
        return <Json value={item} />
    }
    if (item === null || item === undefined) return <>—</>
    if (typeof item === "object") return <Json value={item} />
    return <span className="[overflow-wrap:anywhere]">{String(item)}</span>
  }

  if (def?.type === "list" && Array.isArray(value)) {
    return (
      <div className="flex flex-wrap gap-1">
        {value.map((item, index) => (
          <span key={index}>{render(item, def.of ?? "code")}</span>
        ))}
      </div>
    )
  }
  return render(value, def?.type)
}
