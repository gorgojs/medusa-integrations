import type { FeedDescriptor } from "@gorgo/medusa-feed"

import { RETAILCRM_ICON } from "./icon"

/** The settings of the feed, the same in Settings → Feeds and in the Integration Module. */
export const descriptor = {
  displayName: "feedRetailcrm.name",
  description: "feedRetailcrm.description",
  icon: RETAILCRM_ICON,
  file: { extension: "xml", mimeType: "application/xml" },

  options: {
    shop_name: {
      type: "string",
      maxLength: 255,
      label: "feedRetailcrm.fields.shopName",
      hint: "feedRetailcrm.hints.shopName",
    },
    company: {
      type: "string",
      maxLength: 255,
      label: "feedRetailcrm.fields.company",
      hint: "feedRetailcrm.hints.company",
    },
    sales_channel_id: {
      type: "entity",
      entity: "sales_channel",
      required: true,
      label: "feedRetailcrm.fields.salesChannel",
      hint: "feedRetailcrm.hints.salesChannel",
    },
    currency_code: {
      type: "entity",
      entity: "currency",
      required: true,
      label: "feedRetailcrm.fields.currency",
      hint: "feedRetailcrm.hints.currency",
    },
    product_url_template: {
      type: "string",
      pattern: "^https?://.*\\{handle\\}",
      label: "feedRetailcrm.fields.productUrlTemplate",
      hint: "feedRetailcrm.hints.productUrlTemplate",
      placeholder: "feedRetailcrm.placeholders.productUrlTemplate",
    },
    weight_unit: {
      type: "enum",
      values: ["g", "kg"],
      default: "g",
      label: "feedRetailcrm.fields.weightUnit",
      hint: "feedRetailcrm.hints.weightUnit",
      valueLabels: { g: "feedRetailcrm.units.g", kg: "feedRetailcrm.units.kg" },
    },
    dimension_unit: {
      type: "enum",
      values: ["mm", "cm", "m"],
      default: "cm",
      label: "feedRetailcrm.fields.dimensionUnit",
      hint: "feedRetailcrm.hints.dimensionUnit",
      valueLabels: {
        mm: "feedRetailcrm.units.mm",
        cm: "feedRetailcrm.units.cm",
        m: "feedRetailcrm.units.m",
      },
    },
  },

  sections: [
    {
      id: "shop",
      title: "feedRetailcrm.sections.shop",
      options: [
        "shop_name",
        "company",
        "sales_channel_id",
        "currency_code",
        "product_url_template",
      ],
    },
    {
      id: "units",
      title: "feedRetailcrm.sections.units",
      column: "side",
      options: ["weight_unit", "dimension_unit"],
    },
  ],
} as const satisfies FeedDescriptor
