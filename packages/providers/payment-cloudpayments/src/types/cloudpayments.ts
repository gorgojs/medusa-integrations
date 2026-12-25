/**
 * CloudPayments and CloudKassir shapes this package reads and sends. The vendor publishes no
 * machine-readable spec, so each type cites the section of the documentation it comes from:
 * D is developers.cloudpayments.ru, K is developers.cloudkassir.ru (both read 2026-12-23).
 */

/** API host, the same for test and live sites: test mode is a state of the site (D, "API"). */
export const CLOUDPAYMENTS_API_URL = "https://api.cloudpayments.ru"

/** The widget script (D, "Установка виджета"). */
export const CLOUDPAYMENTS_WIDGET_URL = "https://widget.cloudpayments.ru/bundles/cloudpayments.js"

/** Transaction statuses (D, "Статусы операций"). */
export const CLOUDPAYMENTS_STATUSES = [
  "AwaitingAuthentication",
  "Authorized",
  "Completed",
  "Cancelled",
  "Declined",
] as const

export type CloudPaymentsStatus = (typeof CLOUDPAYMENTS_STATUSES)[number]

/** Operation types in notifications (D, "Типы операций"). */
export const CLOUDPAYMENTS_OPERATION_TYPES = ["Payment", "Refund", "CardPayout"] as const

export type CloudPaymentsOperationType = (typeof CLOUDPAYMENTS_OPERATION_TYPES)[number]

/** One-stage or two-stage payment (D, "Параметры", `paymentSchema`). */
export type CloudPaymentsPaymentSchema = "Single" | "Dual"

/** Languages of the widget (D, "Справочники", "Локализация"). */
export const CLOUDPAYMENTS_CULTURES = ["ru-RU", "en-US", "kk-KZ"] as const

export type CloudPaymentsCulture = (typeof CLOUDPAYMENTS_CULTURES)[number]

/** Payment methods a widget payment can hide (D, "Параметры", `restrictedPaymentMethods`). */
export const CLOUDPAYMENTS_PAYMENT_METHODS = [
  "Card",
  "TcsInstallment",
  "Sbp",
  "TinkoffPay",
  "MirPay",
  "Dolyame",
  "ForeignCard",
  "SberPay",
] as const

export type CloudPaymentsPaymentMethod = (typeof CLOUDPAYMENTS_PAYMENT_METHODS)[number]

/** Every API response: `{ Success, Message, Model }` (D, "Принцип работы"). */
export type CloudPaymentsEnvelope<TModel = unknown> = {
  Success: boolean
  Message: string | null
  Model?: TModel
}

/**
 * A transaction as `/payments/get`, `/payments/find` and token payments return it (D, "Просмотр
 * транзакции", "Оплата по токену"). Only the fields this package reads are typed.
 */
export type CloudPaymentsTransaction = {
  TransactionId: number
  Amount: number
  Currency: string
  PaymentAmount?: number
  PaymentCurrency?: string
  InvoiceId?: string | null
  AccountId?: string | null
  Status: string
  StatusCode?: number
  Reason?: string | null
  ReasonCode?: number | null
  CardHolderMessage?: string | null
  CardFirstSix?: string | null
  CardLastFour?: string | null
  CardType?: string | null
  CardExpDate?: string | null
  Token?: string | null
  TestMode?: boolean
  Refunded?: boolean
}

/** `/payments/refund` answers with the refund's own transaction (D, "Возврат денег"). */
export type CloudPaymentsRefundModel = {
  TransactionId: number
}

/** A declined operation carries the reason in `Model` (D, "Оплата по криптограмме"). */
export type CloudPaymentsDeclineModel = {
  TransactionId?: number
  ReasonCode?: number
  Reason?: string
  CardHolderMessage?: string
}

/** Notification kinds, each on its own address (D, "Уведомления"). */
export const CLOUDPAYMENTS_NOTIFICATIONS = ["check", "pay", "fail", "confirm", "refund", "cancel"] as const

export type CloudPaymentsNotificationKind = (typeof CLOUDPAYMENTS_NOTIFICATIONS)[number]

/**
 * Notification fields, as the url-encoded body carries them: every value is a string (D, Check,
 * Pay, Fail, Confirm, Refund, Cancel). Confirm and Cancel carry no `OperationType` (D, Confirm).
 */
export type CloudPaymentsNotification = {
  TransactionId?: string
  /** The refund notification's link to the payment (D, Refund). */
  PaymentTransactionId?: string
  Amount?: string
  Currency?: string
  PaymentAmount?: string
  PaymentCurrency?: string
  DateTime?: string
  CardFirstSix?: string
  CardLastFour?: string
  CardType?: string
  CardExpDate?: string
  TestMode?: string
  Status?: string
  OperationType?: string
  InvoiceId?: string
  AccountId?: string
  SubscriptionId?: string
  Email?: string
  Reason?: string
  ReasonCode?: string
  Token?: string
  PaymentMethod?: string
  Data?: string
  [key: string]: unknown
}

/** Fields never written to a log: card data, the card token and the buyer's contacts. */
export const NOTIFICATION_PRIVATE_FIELDS = new Set([
  "CardFirstSix",
  "CardLastFour",
  "CardExpDate",
  "CardType",
  "CardId",
  "Token",
  "TokenRecipient",
  "Name",
  "Email",
  "Phone",
  "IpAddress",
  "IpCity",
  "IpRegion",
  "IpDistrict",
  "IpLatitude",
  "IpLongitude",
  "Issuer",
  "Data",
  "CustomFields",
])

/** Answer codes to Check (D, Check). Every other notification is answered with 0. */
export const CHECK_CODES = {
  OK: 0,
  WRONG_INVOICE: 10,
  WRONG_ACCOUNT: 11,
  WRONG_AMOUNT: 12,
  REJECTED: 13,
  EXPIRED: 20,
} as const

export type CheckCode = (typeof CHECK_CODES)[keyof typeof CHECK_CODES]

/** VAT codes of a receipt item; `null` is "no VAT" (K, "Vat"). 20 and 120 expired on 2025-12-31. */
export const RECEIPT_VATS = [0, 5, 7, 10, 22, 105, 107, 110, 122] as const

export type ReceiptVat = (typeof RECEIPT_VATS)[number] | null

/** Payment method sign of a receipt item, tag 1214 (K, "Признак способа расчета"). */
export const RECEIPT_METHODS = [1, 2, 3, 4, 5, 6, 7] as const

export type ReceiptMethod = (typeof RECEIPT_METHODS)[number]

/** Full prepayment and full settlement, the two signs the second receipt flow uses. */
export const RECEIPT_METHOD_PREPAYMENT: ReceiptMethod = 1
export const RECEIPT_METHOD_FULL_PAYMENT: ReceiptMethod = 4

/** The payment subject signs offered as a setting (K, "Признак предмета расчета"). */
export const RECEIPT_OBJECTS = [1, 2, 3, 4, 13] as const

/** A delivery line is a service (K, object 4). */
export const RECEIPT_OBJECT_SERVICE = 4

/** Taxation systems (K, "Система налогообложения"). */
export const TAXATION_SYSTEMS = {
  osn: 0,
  usn_income: 1,
  usn_income_outcome: 2,
  esn: 4,
  patent: 5,
} as const

export type TaxationKey = keyof typeof TAXATION_SYSTEMS

/** The longest item name CloudKassir takes (K, `label`: "от 1 до 124"). */
export const RECEIPT_LABEL_MAX = 124

/** One receipt item (K, "Items"). */
export type ReceiptItem = {
  label: string
  price: number
  quantity: number
  amount: number
  vat: ReceiptVat
  method: number
  object: number
  /** Measure of quantity, tag 2108: 0 is a piece (K, "UnitCode"). */
  unitCode: number
}

/** `CustomerReceipt` (K, "CustomerReceipt"), in the camelCase the widget and the API both take. */
export type CustomerReceipt = {
  items: ReceiptItem[]
  taxationSystem?: number
  email?: string
  phone?: string
  amounts: {
    electronic: number
    advancePayment?: number
    credit?: number
    provision?: number
  }
}

/**
 * Where `confirm`, `refund` and token payments take a receipt: `JsonData.cloudPayments.customerReceipt`
 * (K says a receipt goes with any payment method; the path is the one both vendor modules use).
 */
export type CloudPaymentsJsonData = {
  cloudPayments: { customerReceipt: CustomerReceipt }
}

/** `/kkt/receipt` (K, "Формирование кассового чека"). */
export type KktReceiptRequest = {
  Inn: string
  Type: "Income" | "IncomeReturn" | "Expense" | "ExpenseReturn"
  CustomerReceipt: CustomerReceipt
  InvoiceId?: string
  AccountId?: string
}

/** The widget's `userInfo` (D, "Параметры"). */
export type WidgetUserInfo = {
  accountId?: string
  email?: string
  phone?: string
}

/** The parameters of `widget.start(intentParams)` (D, "Параметры"). */
export type WidgetParams = {
  publicTerminalId: string
  amount: number
  currency: string
  paymentSchema: CloudPaymentsPaymentSchema
  externalId: string
  description: string
  culture: CloudPaymentsCulture
  receiptEmail?: string
  restrictedPaymentMethods?: CloudPaymentsPaymentMethod[]
  userInfo?: WidgetUserInfo
  metadata?: Record<string, unknown>
  receipt?: CustomerReceipt
  tokenize?: boolean
}
