import {
  createInventoryLevelsWorkflow,
  createPriceListsWorkflow,
  createProductCategoriesWorkflow,
  createProductsWorkflow,
  createSalesChannelsWorkflow,
  createStockLocationsWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

export const CURRENCY = "rub"
export const BASE_PRICE = 1000
export const SALE_PRICE = 700
export const STOCK = 10
export const PRODUCT_URL_TEMPLATE = "https://shop.example/products/{handle}"
export const LONG_TITLE = "Ж".repeat(300)

/** The ordered single-variant products before the three-variant one. */
export const SINGLES_BEFORE_BOUNDARY = 99
/** Plain single-variant products, in total. */
export const SINGLES_TOTAL = 101

export type SeededCatalog = {
  salesChannelId: string
  otherSalesChannelId: string
  locationId: string
  parentCategoryId: string
  childCategoryId: string
  /** The three-variant product that sits at the first page boundary. */
  multi: { id: string; variantIds: string[] }
  priced: { id: string; variantId: string }
  hidden: { id: string; variantId: string }
  otherChannel: { id: string; variantId: string }
  longTitle: { id: string; variantId: string }
  color: { id: string; variantId: string }
  cyrillic: { id: string; variantId: string }
  noInventory: { id: string; variantId: string }
  /** Variants of every product in the main sales channel. */
  channelVariantCount: number
  channelProductCount: number
}

const pad = (n: number) => String(n).padStart(3, "0")

const price = (amount = BASE_PRICE) => [{ amount, currency_code: CURRENCY }]

type ProductInput = Record<string, unknown>

const single = (
  key: string,
  overrides: ProductInput,
  variant: Record<string, unknown> = {}
): ProductInput => ({
  title: `Product ${key}`,
  handle: `product-${key}`,
  status: "published",
  options: [{ title: "Default", values: ["Default"] }],
  variants: [
    {
      title: "Default",
      sku: `SKU-${key}`,
      options: { Default: "Default" },
      manage_inventory: true,
      prices: price(),
      ...variant,
    },
  ],
  ...overrides,
})

/**
 * Builds the catalog the generation specs read: the store in rubles, a sales
 * channel with a stock location and another one, a two-level category tree, 101
 * single-variant products plus a three-variant product at the first page
 * boundary (product 100 by id) and the special products the specs look at, and a
 * price list without rules.
 *
 * Ids are given to the plain products and the three-variant one (`prod_a000` ...)
 * so that the boundary is known; the specs still check it against the id order
 * Query returns.
 */
export const seedCatalog = async (
  container: MedusaContainer
): Promise<SeededCatalog> => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const storeModule: any = container.resolve(Modules.STORE)

  const [store] = await storeModule.listStores()
  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: store.id },
      update: {
        supported_currencies: [{ currency_code: CURRENCY, is_default: true }],
      },
    },
  })

  const { result: channels } = await createSalesChannelsWorkflow(container).run({
    input: {
      salesChannelsData: [
        { name: "RetailCRM channel" },
        { name: "Other channel" },
      ],
    },
  })
  const [salesChannel, otherSalesChannel] = channels

  const { result: locations } = await createStockLocationsWorkflow(
    container
  ).run({ input: { locations: [{ name: "Warehouse" }] } })
  const location = locations[0]
  await linkSalesChannelsToStockLocationWorkflow(container).run({
    input: { id: location.id, add: [salesChannel.id] },
  })

  const { result: parents } = await createProductCategoriesWorkflow(
    container
  ).run({
    input: { product_categories: [{ name: "Одежда", is_active: true }] },
  })
  const { result: children } = await createProductCategoriesWorkflow(
    container
  ).run({
    input: {
      product_categories: [
        {
          name: "Футболки",
          is_active: true,
          parent_category_id: parents[0].id,
        },
      ],
    },
  })
  const parentCategoryId = parents[0].id
  const childCategoryId = children[0].id

  const channel = [{ id: salesChannel.id }]
  const common = { sales_channels: channel, category_ids: [childCategoryId] }

  const plain: ProductInput[] = []
  const multiInput: ProductInput = {
    id: `prod_a${pad(SINGLES_BEFORE_BOUNDARY)}`,
    title: "Футболка трёх размеров",
    handle: "tshirt-sizes",
    status: "published",
    options: [{ title: "Size", values: ["S", "M", "L"] }],
    variants: ["S", "M", "L"].map((size) => ({
      title: size,
      sku: `SKU-TSHIRT-${size}`,
      options: { Size: size },
      manage_inventory: true,
      prices: price(),
    })),
    ...common,
  }
  for (let n = 0; n < SINGLES_TOTAL + 1; n++) {
    if (n === SINGLES_BEFORE_BOUNDARY) {
      plain.push(multiInput)
      continue
    }
    plain.push(
      single(pad(n), {
        id: `prod_a${pad(n)}`,
        ...common,
        ...(n === 0
          ? { thumbnail: "https://cdn.example.com/p000.jpg" }
          : {}),
      })
    )
  }

  const specials: ProductInput[] = [
    single("hidden", {
      id: "prod_s01",
      status: "draft",
      title: "Скрытый товар",
      ...common,
    }),
    single("other", {
      id: "prod_s02",
      title: "Товар другого канала",
      sales_channels: [{ id: otherSalesChannel.id }],
      category_ids: [childCategoryId],
    }),
    single("long", { id: "prod_s03", title: LONG_TITLE, ...common }),
    {
      id: "prod_s04",
      title: "Кружка",
      handle: "mug",
      status: "published",
      options: [{ title: "Цвет", values: ["Красный"] }],
      variants: [
        {
          title: "Красный",
          sku: "SKU-MUG",
          options: { Цвет: "Красный" },
          manage_inventory: true,
          prices: price(),
        },
      ],
      ...common,
    },
    {
      id: "prod_s05",
      title: "Сумка",
      handle: "bag",
      status: "published",
      options: [{ title: "Материал", values: ["Кожа"] }],
      variants: [
        {
          title: "Кожа",
          sku: "SKU-BAG",
          options: { Материал: "Кожа" },
          manage_inventory: true,
          prices: price(),
        },
      ],
      ...common,
    },
    single(
      "noinv",
      { id: "prod_s06", title: "Электронная книга", ...common },
      { manage_inventory: false }
    ),
  ]

  const created: Record<string, any> = {}
  for (const batch of [plain, specials]) {
    const { result } = await createProductsWorkflow(container).run({
      input: { products: batch as any },
    })
    for (const product of result) {
      created[product.id] = product
    }
  }

  const inventoryItems: string[] = []
  const { data: variantLinks } = await query.graph({
    entity: "variant",
    fields: ["id", "inventory_items.inventory_item_id"],
    pagination: { take: 1000 },
  })
  for (const variant of variantLinks as any[]) {
    for (const link of variant.inventory_items ?? []) {
      inventoryItems.push(link.inventory_item_id)
    }
  }
  await createInventoryLevelsWorkflow(container).run({
    input: {
      inventory_levels: inventoryItems.map((inventory_item_id) => ({
        inventory_item_id,
        location_id: location.id,
        stocked_quantity: STOCK,
      })),
    },
  })

  const variantOf = (id: string) => created[id].variants[0].id as string
  const priced = { id: "prod_a000", variantId: variantOf("prod_a000") }

  await createPriceListsWorkflow(container).run({
    input: {
      price_lists_data: [
        {
          title: "Sale",
          description: "Sale without rules",
          status: "active" as any,
          type: "sale" as any,
          prices: [
            {
              variant_id: priced.variantId,
              amount: SALE_PRICE,
              currency_code: CURRENCY,
            },
          ],
        },
      ],
    },
  })

  const special = (id: string) => ({ id, variantId: variantOf(id) })
  const multi = created[multiInput.id as string]

  return {
    salesChannelId: salesChannel.id,
    otherSalesChannelId: otherSalesChannel.id,
    locationId: location.id,
    parentCategoryId,
    childCategoryId,
    multi: {
      id: multi.id,
      variantIds: multi.variants.map((variant: any) => variant.id),
    },
    priced,
    hidden: special("prod_s01"),
    otherChannel: special("prod_s02"),
    longTitle: special("prod_s03"),
    color: special("prod_s04"),
    cyrillic: special("prod_s05"),
    noInventory: special("prod_s06"),
    channelProductCount: plain.length + specials.length - 1,
    channelVariantCount: plain.length - 1 + 3 + specials.length - 1,
  }
}
