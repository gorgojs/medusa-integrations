import { container } from "@medusajs/framework"
import { BigNumberInput } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { ReceiptSource, sumTaxRates } from "../utils/receipt"

type TaxLine = { rate?: BigNumberInput | null }

/** The part of a Medusa cart a CloudPayments payment needs. */
export type CloudPaymentsCart = {
  id: string
  email?: string | null
  currency_code?: string | null
  customer_id?: string | null
  /** A guest checkout has a customer too, without an account. */
  customer?: { id?: string | null; has_account?: boolean | null } | null
  total?: BigNumberInput | null
  items?: Array<{
    id?: string
    title?: string | null
    product_title?: string | null
    variant_title?: string | null
    quantity: BigNumberInput
    total?: BigNumberInput | null
    tax_lines?: TaxLine[] | null
  }> | null
  shipping_methods?: Array<{
    id?: string
    name?: string | null
    total?: BigNumberInput | null
    tax_lines?: TaxLine[] | null
  }> | null
  shipping_address?: { phone?: string | null } | null
  billing_address?: { phone?: string | null } | null
}

/** Asking for `total` and `items.total` makes the cart module compute the totals. */
export const CART_FIELDS = [
  "id",
  "email",
  "currency_code",
  "customer_id",
  "customer.id",
  "customer.has_account",
  "total",
  "items.id",
  "items.title",
  "items.product_title",
  "items.variant_title",
  "items.quantity",
  "items.total",
  "items.tax_lines.rate",
  "shipping_methods.id",
  "shipping_methods.name",
  "shipping_methods.total",
  "shipping_methods.tax_lines.rate",
  "shipping_address.phone",
  "billing_address.phone",
]

/**
 * The cart a payment session pays for, or `null` for a session whose collection belongs to no cart,
 * such as an order edit. Read through Query in the global container, which the payment module's own
 * container does not have. Nothing here comes from the session data: the storefront writes it.
 */
export async function getCloudPaymentsCart(sessionId: string): Promise<CloudPaymentsCart | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: sessions } = await query.graph({
    entity: "payment_session",
    fields: ["id", "payment_collection_id"],
    filters: { id: sessionId },
  })
  const collectionId = (sessions as Array<{ payment_collection_id?: string }>)[0]?.payment_collection_id
  if (!collectionId) {
    return null
  }
  const { data: links } = await query.graph({
    entity: "cart_payment_collection",
    fields: ["cart_id"],
    filters: { payment_collection_id: collectionId },
  })
  const cartId = (links as Array<{ cart_id?: string }>)[0]?.cart_id
  if (!cartId) {
    return null
  }
  const { data: carts } = await query.graph({ entity: "cart", fields: CART_FIELDS, filters: { id: cartId } })
  return ((carts as CloudPaymentsCart[])[0] ?? null) as CloudPaymentsCart | null
}

/** The customer the widget passes as `accountId`: only one with an account, never a guest. */
export function accountIdOf(cart: CloudPaymentsCart | null): string | null {
  return cart?.customer?.has_account && cart.customer.id ? cart.customer.id : null
}

function itemTitle(item: NonNullable<CloudPaymentsCart["items"]>[number]): string {
  const product = item.product_title?.trim()
  const variant = item.variant_title?.trim()
  if (product) {
    return variant && variant !== product ? `${product} (${variant})` : product
  }
  return item.title?.trim() || "—"
}

/** The cart as the receipt builder reads it. */
export function toReceiptSource(cart: CloudPaymentsCart): ReceiptSource {
  return {
    items: (cart.items ?? []).map((item) => ({
      title: itemTitle(item),
      quantity: Number(item.quantity),
      total: item.total ?? 0,
      taxRate: sumTaxRates(item.tax_lines),
    })),
    shipping: (cart.shipping_methods ?? []).map((method) => ({
      title: method.name?.trim() || "Доставка",
      quantity: 1,
      total: method.total ?? 0,
      taxRate: sumTaxRates(method.tax_lines),
    })),
    email: cart.email,
    phone: cart.shipping_address?.phone || cart.billing_address?.phone,
  }
}
