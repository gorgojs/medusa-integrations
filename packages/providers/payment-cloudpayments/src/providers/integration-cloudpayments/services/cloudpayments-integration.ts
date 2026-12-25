import { AbstractIntegrationProvider, defineIntegration, z } from "@gorgo/medusa-integration"
import type { IntegrationDescriptorInput } from "@gorgo/medusa-integration"
import type { Logger } from "@medusajs/framework/types"
import { CloudPaymentsApiError, createCloudPaymentsClient } from "../../../lib/cloudpayments-client"
import { ProviderKeys } from "../../../types"
import type { CloudPaymentsOptions } from "../../../types/options"
import { CLOUDPAYMENTS_ICON } from "../icon"
import {
  ITEM_METHOD_LABELS,
  ITEM_OBJECT_LABELS,
  noOuterSpaces,
  POST_SALE_RECEIPT_EVENTS,
  POST_SALE_RECEIPT_LABELS,
  RECEIPT_METHODS,
  RECEIPT_MODE_LABELS,
  RECEIPT_MODES,
  RECEIPT_OBJECTS,
  requiredWhenReceipt,
  TAXATION_KEYS,
  TAXATION_LABELS,
  validInn,
  VAT_LABELS,
  VAT_SETTINGS,
} from "../utils"

/** A connection test reports through its result, so the client logs nothing here. */
const silentLogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
} as unknown as Logger

const descriptor = defineIntegration({
  category: "payment",
  displayName: "cloudpayments.name",
  description: "cloudpayments.description",
  icon: CLOUDPAYMENTS_ICON,
  preferredLayoutId: "core:two-column",

  options: {
    publicId: {
      type: "string",
      required: true,
      minLength: 1,
      control: "text",
      label: "cloudpayments.fields.publicId",
      hint: "cloudpayments.hints.publicId",
      validate: noOuterSpaces,
    },
    apiSecret: {
      type: "string",
      required: true,
      minLength: 1,
      secret: true,
      control: "secret",
      label: "cloudpayments.fields.apiSecret",
      hint: "cloudpayments.hints.apiSecret",
    },
    capture: {
      type: "boolean",
      default: true,
      control: "switch",
      label: "cloudpayments.fields.capture",
      hint: "cloudpayments.hints.capture",
    },
    useReceipt: {
      type: "boolean",
      default: false,
      control: "switch",
      label: "cloudpayments.fields.useReceipt",
      hint: "cloudpayments.hints.useReceipt",
    },
    taxation: {
      type: "enum",
      values: TAXATION_KEYS,
      control: "select",
      label: "cloudpayments.fields.taxation",
      hint: "cloudpayments.hints.taxation",
      valueLabels: TAXATION_LABELS,
      visibleWhen: { field: "useReceipt", equals: true },
    },
    taxItemDefault: {
      type: "enum",
      values: VAT_SETTINGS,
      control: "select",
      label: "cloudpayments.fields.taxItemDefault",
      hint: "cloudpayments.hints.taxItemDefault",
      valueLabels: VAT_LABELS,
      visibleWhen: { field: "useReceipt", equals: true },
      validate: requiredWhenReceipt,
    },
    taxShippingDefault: {
      type: "enum",
      values: VAT_SETTINGS,
      control: "select",
      label: "cloudpayments.fields.taxShippingDefault",
      hint: "cloudpayments.hints.taxShippingDefault",
      valueLabels: VAT_LABELS,
      visibleWhen: { field: "useReceipt", equals: true },
      validate: requiredWhenReceipt,
    },
    itemObject: {
      type: "enum",
      values: RECEIPT_OBJECTS,
      default: 1,
      control: "select",
      label: "cloudpayments.fields.itemObject",
      hint: "cloudpayments.hints.itemObject",
      valueLabels: ITEM_OBJECT_LABELS,
      visibleWhen: { field: "useReceipt", equals: true },
    },
    receiptMode: {
      type: "enum",
      values: RECEIPT_MODES,
      default: "single",
      control: "select",
      label: "cloudpayments.fields.receiptMode",
      hint: "cloudpayments.hints.receiptMode",
      valueLabels: RECEIPT_MODE_LABELS,
      visibleWhen: { field: "useReceipt", equals: true },
    },
    itemMethod: {
      type: "enum",
      values: RECEIPT_METHODS,
      default: 4,
      control: "select",
      label: "cloudpayments.fields.itemMethod",
      hint: "cloudpayments.hints.itemMethod",
      valueLabels: ITEM_METHOD_LABELS,
      visibleWhen: { field: "useReceipt", equals: true },
    },
    inn: {
      type: "string",
      control: "text",
      label: "cloudpayments.fields.inn",
      hint: "cloudpayments.hints.inn",
      visibleWhen: { field: "receiptMode", equals: "prepayment" },
      validate: validInn,
    },
    postSaleReceiptOn: {
      type: "enum",
      values: POST_SALE_RECEIPT_EVENTS,
      default: "delivery",
      control: "select",
      label: "cloudpayments.fields.postSaleReceiptOn",
      hint: "cloudpayments.hints.postSaleReceiptOn",
      valueLabels: POST_SALE_RECEIPT_LABELS,
      visibleWhen: { field: "receiptMode", equals: "prepayment" },
    },
  },

  sections: [
    {
      id: "credentials",
      title: "cloudpayments.sections.credentials",
      options: ["publicId", "apiSecret"],
    },
    {
      id: "behavior",
      title: "cloudpayments.sections.behavior",
      column: "side",
      options: ["capture"],
    },
    {
      id: "receipt",
      title: "cloudpayments.sections.receipt",
      options: [
        "useReceipt",
        "taxation",
        "taxItemDefault",
        "taxShippingDefault",
        "itemObject",
        "itemMethod",
        "receiptMode",
        "inn",
        "postSaleReceiptOn",
      ],
    },
  ],

  // `POST /test` only checks the keys. Never throws.
  testConnection: async ({ options }) => {
    const { publicId, apiSecret } = options
    if (!publicId || !apiSecret) {
      return { status: "failed", message: "Public ID or API Secret is missing" }
    }
    try {
      await createCloudPaymentsClient({ publicId, apiSecret }, { logger: silentLogger }).test()
      return { status: "passed", message: "CloudPayments accepted the keys" }
    } catch (error) {
      const status = error instanceof CloudPaymentsApiError ? error.status : undefined
      if (status === 401) {
        return { status: "failed", message: "Public ID or API Secret is wrong" }
      }
      const reason = (error as Error)?.message ?? "Connection failed"
      return { status: "failed", message: status ? `HTTP ${status}: ${reason}` : reason }
    }
  },
})

export type CloudPaymentsDescriptorOptions = z.infer<typeof descriptor.optionsSchema>

/** Fails the type check when the descriptor and `CloudPaymentsOptions` drift apart. */
type AssertOptions<T extends CloudPaymentsOptions> = T
export type CheckedCloudPaymentsOptions = AssertOptions<CloudPaymentsDescriptorOptions>

/**
 * Integration-provider for CloudPayments: declares the options contract (identifier → `provider_id`
 * "int_cloudpayments"). Payment behaviour lives in the separate `payment-cloudpayments` provider.
 */
export class CloudPaymentsIntegrationProvider extends AbstractIntegrationProvider {
  static identifier = ProviderKeys.CLOUDPAYMENTS

  get descriptor(): IntegrationDescriptorInput {
    return descriptor
  }
}

export default CloudPaymentsIntegrationProvider
