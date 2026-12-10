/** The currencies a YML feed accepts in `currencyId`. */
export const YML_CURRENCIES = ["RUB", "RUR", "UAH", "BYN", "KZT", "USD", "EUR"] as const

type Query = {
  graph: (config: { entity: string; fields: string[]; filters?: Record<string, unknown> }) => Promise<{ data: any[] }>
}

type StoreCurrency = { currency_code: string; is_default?: boolean | null }

/**
 * The currency of the feed's prices: the store's default currency when a YML feed accepts it,
 * otherwise RUB when the store sells in it, otherwise the first accepted one the store has. `null`
 * when the store has none of them.
 */
export async function feedCurrency(query: Query): Promise<{ currency: string | null; store: string[] }> {
  const { data } = await query.graph({
    entity: "store",
    fields: ["supported_currencies.currency_code", "supported_currencies.is_default"],
  })
  const currencies: StoreCurrency[] = data?.[0]?.supported_currencies ?? []
  const store = currencies.map((c) => c.currency_code.toUpperCase())
  const accepted = (code: string) => (YML_CURRENCIES as readonly string[]).includes(code)

  const fallback = currencies.find((c) => c.is_default)?.currency_code.toUpperCase()
  if (fallback && accepted(fallback)) return { currency: fallback, store }
  if (store.includes("RUB")) return { currency: "RUB", store }
  return { currency: store.find(accepted) ?? null, store }
}

type Price = {
  amount?: number | string | null
  currency_code?: string | null
  rules_count?: number | null
  min_quantity?: number | string | null
  price_list_id?: string | null
}

/** A base price: not from a price list, without rules, and not only for a larger quantity. */
const isBase = (price: Price) =>
  !price.price_list_id && !price.rules_count && (price.min_quantity == null || Number(price.min_quantity) <= 1)

/**
 * The price of each product in the feed's currency: the lowest base price among its variants, in
 * the currency's main units, as Medusa stores it. A product without one is missing from the map.
 */
export async function productPrices(query: Query, productIds: string[], currency: string): Promise<Map<string, number>> {
  const prices = new Map<string, number>()
  if (productIds.length === 0) return prices
  const { data } = await query.graph({
    entity: "product",
    fields: ["id", "variants.id", "variants.prices.*"],
    filters: { id: productIds },
  })
  for (const product of data ?? []) {
    let lowest: number | undefined
    for (const variant of product.variants ?? []) {
      for (const price of (variant?.prices ?? []) as Price[]) {
        if (price.currency_code?.toUpperCase() !== currency || !isBase(price)) continue
        const amount = Number(price.amount)
        if (!Number.isFinite(amount)) continue
        if (lowest === undefined || amount < lowest) lowest = amount
      }
    }
    if (lowest !== undefined) prices.set(product.id, lowest)
  }
  return prices
}
