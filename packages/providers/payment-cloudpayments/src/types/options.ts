import type { TaxationKey } from "./cloudpayments"
import type { ReceiptMode, VatSetting } from "../utils/receipt"

/**
 * The merchant's settings of one CloudPayments instance, resolved from the integration module.
 * The descriptor in `providers/integration-cloudpayments` declares the same keys.
 */
export type CloudPaymentsOptions = {
  publicId: string
  apiSecret: string
  /** One-stage payment; off gives a hold captured from Admin. On by default. */
  capture?: boolean
  useReceipt?: boolean
  taxation?: TaxationKey
  taxItemDefault?: VatSetting
  taxShippingDefault?: VatSetting
  /** Tag 1212 of goods lines: 1, 2, 3, 4 or 13. */
  itemObject?: number | string
  /** Tag 1214 in `single` mode, 1–7. */
  itemMethod?: number | string
  receiptMode?: ReceiptMode
  /** The INN the cash register is registered to, for the settlement receipt. */
  inn?: string
  /** When the settlement receipt goes: the order delivered, or shipped. */
  postSaleReceiptOn?: "delivery" | "shipment"
}
