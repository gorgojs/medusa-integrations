import { container as globalContainer } from "@medusajs/framework"
import {
  AbstractPaymentProvider,
  ContainerRegistrationKeys,
  MedusaError,
  PaymentActions,
  PaymentSessionStatus,
} from "@medusajs/framework/utils"
import {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  BigNumberInput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  Logger,
  ProviderWebhookPayload,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types"
import { createTelemetryClient } from "@gorgo/telemetry"
import { resolveIntegrationOptions } from "@gorgo/medusa-integration"
import { CloudPaymentsClient, createCloudPaymentsClient } from "../../../lib/cloudpayments-client"
import { ProviderKeys } from "../../../types"
import {
  CloudPaymentsCulture,
  CloudPaymentsNotification,
  CloudPaymentsTransaction,
  CustomerReceipt,
  WidgetParams,
} from "../../../types/cloudpayments"
import type { CloudPaymentsOptions } from "../../../types/options"
import { sameAmount, toAmountNumber, toAmountString } from "../../../utils/amounts"
import { DEFAULT_CULTURE, descriptionFor } from "../../../utils/culture"
import {
  CloudPaymentsSessionData,
  readReceipt,
  readRefunds,
  readSessionInput,
  readTransactionId,
  toPaymentData,
} from "../../../utils/payment-data"
import { buildReceipt, buildRefundReceipt, normalizePhone, ReceiptOptions, toJsonData } from "../../../utils/receipt"
import { toRawBuffer, verifyNotification } from "../../../utils/signature"
import { sessionStatusFor, webhookActionFor } from "../../../utils/status-map"
import {
  buildCloudPaymentsPaymentParamsWorkflow,
  type BuildCloudPaymentsPaymentParamsInput,
} from "../../../workflows/build-cloudpayments-payment-params"
import {
  buildCloudPaymentsReceiptWorkflow,
  type BuildCloudPaymentsReceiptInput,
} from "../../../workflows/build-cloudpayments-receipt"
import {
  accountIdOf,
  type CloudPaymentsCart,
  getCloudPaymentsCart,
  toReceiptSource,
} from "../../../workflows/get-cloudpayments-cart"

/** The session a notification names, as Medusa keeps it. */
export type NotifiedSession = {
  id: string
  provider_id?: string | null
  amount?: BigNumberInput | null
  currency_code?: string | null
  status?: string | null
  data?: Record<string, unknown> | null
}

function messageOf(error: unknown): string {
  // workflow failures arrive as plain objects, not Error instances
  return (error as { message?: string } | undefined)?.message ?? String(error)
}

function withoutUndefined<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T
}

function toNumber(value: number | string | undefined | null): number | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined
  }
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

/** The receipt settings of an instance as the receipt builder reads them. */
export function receiptOptionsOf(options: CloudPaymentsOptions): ReceiptOptions {
  return {
    taxation: options.taxation ?? null,
    taxItemDefault: options.taxItemDefault ?? null,
    taxShippingDefault: options.taxShippingDefault ?? null,
    itemMethod: toNumber(options.itemMethod) ?? null,
    itemObject: toNumber(options.itemObject) ?? null,
    receiptMode: options.receiptMode ?? "single",
  }
}

/** Selected fields of the data for a log line: never the widget's contacts or the receipt. */
function loggable(data: Partial<CloudPaymentsSessionData> | Record<string, unknown> | undefined | null) {
  const session = (data ?? {}) as Partial<CloudPaymentsSessionData>
  return withoutUndefined({
    session_id: session.session_id,
    instance_id: session.instance_id,
    cart_id: session.cart_id,
    amount: session.amount,
    currency_code: session.currency_code,
    capture: session.capture,
    transaction_id: session.transaction_id,
    status: session.status,
    refunds: Array.isArray(session.refunds) ? session.refunds.length : undefined,
  })
}

abstract class CloudPaymentsBase extends AbstractPaymentProvider {
  protected logger_: Logger
  protected instanceId_: string | null
  private static telemetry_ = createTelemetryClient({ packageDir: __dirname })

  static validateOptions(_options: Record<string, unknown>): void {
    CloudPaymentsBase.telemetry_.track("plugin.started")
  }

  constructor(container: { logger: Logger } & Record<string, any>, options?: Record<string, unknown>) {
    super(container, options)
    this.logger_ = container.logger
    this.instanceId_ = (options?.id as string | undefined) ?? null
  }

  /** The merchant's settings of this instance, from the integration module. */
  protected async resolveOptions(): Promise<CloudPaymentsOptions> {
    return resolveIntegrationOptions<CloudPaymentsOptions>({
      identifier: ProviderKeys.CLOUDPAYMENTS,
      instance_id: this.instanceId_,
    })
  }

  protected getClient(options: CloudPaymentsOptions): CloudPaymentsClient {
    return createCloudPaymentsClient({ publicId: options.publicId, apiSecret: options.apiSecret }, { logger: this.logger_ })
  }

  protected getCart(sessionId: string): Promise<CloudPaymentsCart | null> {
    return getCloudPaymentsCart(sessionId)
  }

  /** The session a notification names, read through Query in the global container. */
  protected async getSession(sessionId: string): Promise<NotifiedSession | null> {
    const query = globalContainer.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "payment_session",
      fields: ["id", "provider_id", "amount", "currency_code", "status", "data"],
      filters: { id: sessionId },
    })
    return ((data as NotifiedSession[])[0] ?? null) as NotifiedSession | null
  }

  protected async runPaymentParams(input: BuildCloudPaymentsPaymentParamsInput): Promise<WidgetParams> {
    const { result } = await buildCloudPaymentsPaymentParamsWorkflow(globalContainer).run({ input })
    return result as WidgetParams
  }

  protected async runReceipt(input: BuildCloudPaymentsReceiptInput): Promise<CustomerReceipt> {
    const { result } = await buildCloudPaymentsReceiptWorkflow(globalContainer).run({ input })
    return result as CustomerReceipt
  }

  /** The instance id this provider runs, kept in the data for the routes and the second receipt. */
  get instanceId(): string | null {
    return this.instanceId_
  }

  /**
   * The cart behind a session. Receipts need it; without receipts a failed read only loses the
   * description and the contacts.
   */
  private async readCart(sessionId: string, required: boolean): Promise<CloudPaymentsCart | null> {
    try {
      const cart = await this.getCart(sessionId)
      if (!cart && required) {
        throw new MedusaError(MedusaError.Types.NOT_FOUND, `payment session ${sessionId} belongs to no cart`)
      }
      return cart
    } catch (error) {
      if (required) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `CloudPayments receipts need the cart of payment session ${sessionId}: ${messageOf(error)}`
        )
      }
      this.logger_.warn(
        `CloudPaymentsBase: could not read the cart of payment session ${sessionId}, the widget goes without contacts: ${messageOf(error)}`
      )
      return null
    }
  }

  /**
   * Everything the widget and later calls need, built from the cart and the settings. The amount and
   * the currency come from Medusa, never from the storefront's data.
   */
  private async buildSession(args: {
    amount: BigNumberInput
    currencyCode: string
    sessionId: string
    culture: CloudPaymentsCulture
    options: CloudPaymentsOptions
  }): Promise<CloudPaymentsSessionData> {
    const { options, sessionId, culture } = args
    const useReceipt = !!options.useReceipt
    const cart = await this.readCart(sessionId, useReceipt)
    const capture = options.capture ?? true
    const accountId = accountIdOf(cart)

    let receipt: CustomerReceipt | undefined
    if (useReceipt && cart) {
      const built = buildReceipt(toReceiptSource(cart), receiptOptionsOf(options), { amount: args.amount, logger: this.logger_ })
      receipt = await this.runReceipt({
        purpose: "payment",
        cart,
        ids: { session_id: sessionId },
        receipt: built,
        amount: args.amount,
      })
    }

    const email = cart?.email || undefined
    const phone = normalizePhone(cart?.shipping_address?.phone || cart?.billing_address?.phone)
    const built: WidgetParams = withoutUndefined({
      publicTerminalId: options.publicId,
      amount: toAmountNumber(args.amount),
      currency: args.currencyCode.toUpperCase(),
      paymentSchema: capture ? ("Single" as const) : ("Dual" as const),
      externalId: sessionId,
      description: descriptionFor(culture, cart?.id ?? sessionId),
      culture,
      receiptEmail: email,
      userInfo: withoutUndefined({ accountId: accountId ?? undefined, email, phone }),
      metadata: withoutUndefined({ cart_id: cart?.id }),
      receipt,
    })
    const widget = await this.runPaymentParams({ cart, params: built })

    return toPaymentData({
      session_id: sessionId,
      instance_id: this.instanceId_,
      cart_id: cart?.id ?? null,
      account_id: accountId,
      amount: toAmountNumber(args.amount),
      currency_code: args.currencyCode.toLowerCase(),
      capture,
      culture,
      widget,
      receipt: receipt ?? null,
    })
  }

  /**
   * Medusa calls this when the storefront creates the session, which it does when the buyer clicks
   * the pay button. Nothing is sent to CloudPayments: the widget starts the payment in the browser
   * with the parameters returned in `data.widget`.
   */
  async initiatePayment({ amount, currency_code, data, context }: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const input = readSessionInput(data as Record<string, unknown> | undefined)
    const sessionId = input.sessionId ?? (context?.idempotency_key as string | undefined)
    this.logger_.debug(
      `CloudPaymentsBase.initiatePayment input: ${JSON.stringify({
        amount,
        currency_code,
        session_id: sessionId,
        culture: input.culture,
        data_keys: Object.keys(data ?? {}),
      })}`
    )
    try {
      if (!sessionId) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "CloudPayments initiatePayment needs data.session_id")
      }
      if (input.dropped.length) {
        this.logger_.debug(`CloudPaymentsBase.initiatePayment ignores session data keys: ${input.dropped.join(", ")}`)
      }
      const session = await this.buildSession({
        amount,
        currencyCode: currency_code,
        sessionId,
        culture: input.culture ?? DEFAULT_CULTURE,
        options: await this.resolveOptions(),
      })
      // the dropped keys arrived in data and Medusa stores data merged with the output
      const output: InitiatePaymentOutput = {
        id: sessionId,
        status: PaymentSessionStatus.PENDING,
        data: { ...Object.fromEntries(input.dropped.map((key) => [key, null])), ...session },
      }
      this.logger_.debug(`CloudPaymentsBase.initiatePayment output: ${JSON.stringify(loggable(session))}`)
      return output
    } catch (error) {
      throw this.fail("initiatePayment", error, { session_id: sessionId })
    }
  }

  /** The widget parameters for a new amount. Nothing is sent to CloudPayments. */
  async updatePayment({ amount, currency_code, data, context }: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    const previous = (data ?? {}) as Partial<CloudPaymentsSessionData>
    const sessionId = previous.session_id ?? (context?.idempotency_key as string | undefined)
    this.logger_.debug(
      `CloudPaymentsBase.updatePayment input: ${JSON.stringify({ amount, currency_code, data: loggable(previous) })}`
    )
    if (readTransactionId(previous as Record<string, unknown>)) {
      // a paid session keeps the parameters it was paid with
      return { data: previous as Record<string, unknown> }
    }
    try {
      if (!sessionId) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "CloudPayments updatePayment needs data.session_id")
      }
      const session = await this.buildSession({
        amount,
        currencyCode: currency_code,
        sessionId,
        culture: (previous.culture as CloudPaymentsCulture | null) ?? DEFAULT_CULTURE,
        options: await this.resolveOptions(),
      })
      this.logger_.debug(`CloudPaymentsBase.updatePayment output: ${JSON.stringify(loggable(session))}`)
      return { status: PaymentSessionStatus.PENDING, data: session as unknown as Record<string, unknown> }
    } catch (error) {
      throw this.fail("updatePayment", error, { session_id: sessionId })
    }
  }

  /** The transaction of a session: by its id once known, else the last one with the session's invoice id. */
  protected async findTransaction(client: CloudPaymentsClient, session: Partial<CloudPaymentsSessionData>): Promise<CloudPaymentsTransaction | null> {
    const transactionId = readTransactionId(session as Record<string, unknown>)
    if (transactionId) {
      return client.getPayment(transactionId)
    }
    if (!session.session_id) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "CloudPayments needs data.session_id to find the payment")
    }
    return client.findPayment(session.session_id)
  }

  /** Whether a transaction is for the session's amount and currency. */
  private matchesSession(transaction: CloudPaymentsTransaction, session: Partial<CloudPaymentsSessionData>): boolean {
    return (
      sameAmount(transaction.Amount, session.amount) &&
      !!session.currency_code &&
      transaction.Currency?.toUpperCase() === session.currency_code.toUpperCase()
    )
  }

  /**
   * Called when the cart is completed, by the storefront after the widget or by the Pay route. It
   * reads the payment: a lost Pay notification is closed here (`decisions.md`, 23.12).
   */
  async authorizePayment({ data }: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const session = (data ?? {}) as Partial<CloudPaymentsSessionData>
    this.logger_.debug(`CloudPaymentsBase.authorizePayment input: ${JSON.stringify(loggable(session))}`)
    try {
      const client = this.getClient(await this.resolveOptions())
      const transaction = await this.findTransaction(client, session)
      if (!transaction) {
        const output = { status: PaymentSessionStatus.PENDING, data: session as Record<string, unknown> }
        this.logger_.debug(`CloudPaymentsBase.authorizePayment output: ${JSON.stringify({ status: output.status })}`)
        return output
      }
      const next = { ...session, transaction_id: transaction.TransactionId, status: transaction.Status }
      let status: PaymentSessionStatus
      if (transaction.Status === "Authorized" || transaction.Status === "Completed") {
        if (this.matchesSession(transaction, session)) {
          status = transaction.Status === "Completed" ? PaymentSessionStatus.CAPTURED : PaymentSessionStatus.AUTHORIZED
        } else {
          status = PaymentSessionStatus.ERROR
          this.logger_.error(
            `CloudPayments transaction ${transaction.TransactionId} is for ${transaction.Amount} ${transaction.Currency}, payment session ${session.session_id} is for ${session.amount} ${session.currency_code}: not authorizing it`
          )
        }
      } else if (transaction.Status === "Declined" || transaction.Status === "Cancelled") {
        status = PaymentSessionStatus.ERROR
      } else {
        status = sessionStatusFor(transaction.Status, this.logger_)
      }
      this.logger_.debug(
        `CloudPaymentsBase.authorizePayment output: ${JSON.stringify({ status, transaction_id: transaction.TransactionId, cp_status: transaction.Status })}`
      )
      return { status, data: next as Record<string, unknown> }
    } catch (error) {
      throw this.fail("authorizePayment", error, { session_id: session.session_id ?? undefined })
    }
  }

  /**
   * Captures a hold in full. Medusa passes no amount to a provider's capture (`CapturePaymentInput`
   * is empty), so a partial capture from Admin still confirms the whole hold.
   */
  async capturePayment({ data, context }: CapturePaymentInput): Promise<CapturePaymentOutput> {
    const session = (data ?? {}) as Partial<CloudPaymentsSessionData>
    const key = context?.idempotency_key as string | undefined
    this.logger_.debug(`CloudPaymentsBase.capturePayment input: ${JSON.stringify({ ...loggable(session), idempotency_key: key })}`)
    try {
      const client = this.getClient(await this.resolveOptions())
      const transaction = await this.findTransaction(client, session)
      if (!transaction) {
        throw new MedusaError(MedusaError.Types.NOT_FOUND, `CloudPayments has no payment for session ${session.session_id}`)
      }
      if (transaction.Status === "Completed") {
        this.logger_.debug(`CloudPaymentsBase.capturePayment: transaction ${transaction.TransactionId} is already completed`)
        return { data: { ...session, transaction_id: transaction.TransactionId, status: "Completed" } as Record<string, unknown> }
      }
      if (transaction.Status !== "Authorized") {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          `CloudPayments transaction ${transaction.TransactionId} is ${transaction.Status} and cannot be captured`
        )
      }
      const receipt = readReceipt(session as Record<string, unknown>)
      await client.confirm(
        {
          transactionId: transaction.TransactionId,
          amount: toAmountNumber(session.amount ?? transaction.Amount),
          jsonData: receipt ? toJsonData(receipt) : undefined,
        },
        key ?? `capture-${transaction.TransactionId}`
      )
      this.logger_.info(`CloudPayments transaction ${transaction.TransactionId} confirmed for payment session ${session.session_id}`)
      const output = { data: { ...session, transaction_id: transaction.TransactionId, status: "Completed" } as Record<string, unknown> }
      this.logger_.debug(`CloudPaymentsBase.capturePayment output: ${JSON.stringify(loggable(output.data))}`)
      return output
    } catch (error) {
      throw this.fail("capturePayment", error, { session_id: session.session_id ?? undefined })
    }
  }

  /**
   * Refunds through the API, partially too. A failure is thrown, so Medusa records no refund (К2);
   * the refund's own transaction id is added to `refunds`.
   */
  async refundPayment({ data, amount, context }: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const session = (data ?? {}) as Partial<CloudPaymentsSessionData>
    const key = context?.idempotency_key as string | undefined
    this.logger_.debug(
      `CloudPaymentsBase.refundPayment input: ${JSON.stringify({ amount, idempotency_key: key, data: loggable(session) })}`
    )
    const previous = readRefunds(session as Record<string, unknown>)
    if (key && previous.some((refund) => refund.idempotency_key === key)) {
      return { data: session as Record<string, unknown> }
    }
    try {
      const options = await this.resolveOptions()
      const client = this.getClient(options)
      let transactionId = readTransactionId(session as Record<string, unknown>)
      if (!transactionId) {
        transactionId = (await this.findTransaction(client, session))?.TransactionId
      }
      if (!transactionId) {
        throw new MedusaError(MedusaError.Types.NOT_FOUND, `CloudPayments has no payment for session ${session.session_id}`)
      }

      let jsonData
      const paymentReceipt = readReceipt(session as Record<string, unknown>)
      if (options.useReceipt && paymentReceipt) {
        const built = buildRefundReceipt(paymentReceipt, amount, session.cart_id ?? session.session_id ?? "", receiptOptionsOf(options))
        jsonData = toJsonData(
          await this.runReceipt({
            purpose: "refund",
            cart: null,
            ids: { session_id: session.session_id ?? null },
            receipt: built,
            amount,
          })
        )
      }

      const value = toAmountNumber(amount)
      const refund = await client.refund(
        { transactionId, amount: value, jsonData },
        key ?? `refund-${transactionId}-${toAmountString(amount)}-${previous.length + 1}`
      )
      this.logger_.info(
        `CloudPayments refund ${refund.TransactionId} of ${toAmountString(amount)} for transaction ${transactionId} (payment session ${session.session_id})`
      )
      const output = {
        data: {
          ...session,
          transaction_id: transactionId,
          refunds: [...previous, { transaction_id: refund.TransactionId, amount: value, idempotency_key: key ?? null }],
        } as Record<string, unknown>,
      }
      this.logger_.debug(`CloudPaymentsBase.refundPayment output: ${JSON.stringify(loggable(output.data))}`)
      return output
    } catch (error) {
      throw this.fail("refundPayment", error, { session_id: session.session_id ?? undefined })
    }
  }

  /**
   * Releases a hold. A captured payment is refunded, not canceled, and a payment CloudPayments
   * never saw needs nothing. A failure is thrown, so Medusa does not mark the payment canceled.
   */
  async cancelPayment({ data, context }: CancelPaymentInput): Promise<CancelPaymentOutput> {
    const session = (data ?? {}) as Partial<CloudPaymentsSessionData>
    const key = context?.idempotency_key as string | undefined
    this.logger_.debug(`CloudPaymentsBase.cancelPayment input: ${JSON.stringify({ ...loggable(session), idempotency_key: key })}`)
    try {
      const client = this.getClient(await this.resolveOptions())
      const transaction = await this.findTransaction(client, session)
      if (!transaction) {
        return { data: session as Record<string, unknown> }
      }
      if (transaction.Status === "Completed") {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          `CloudPayments transaction ${transaction.TransactionId} is completed: a captured payment is returned with a refund`
        )
      }
      if (transaction.Status === "Authorized") {
        await client.void(transaction.TransactionId, key ?? `void-${transaction.TransactionId}`)
        this.logger_.info(`CloudPayments hold ${transaction.TransactionId} released for payment session ${session.session_id}`)
        return { data: { ...session, transaction_id: transaction.TransactionId, status: "Cancelled" } as Record<string, unknown> }
      }
      return { data: { ...session, transaction_id: transaction.TransactionId, status: transaction.Status } as Record<string, unknown> }
    } catch (error) {
      throw this.fail("cancelPayment", error, { session_id: session.session_id ?? undefined })
    }
  }

  /**
   * Medusa deletes sessions whenever the cart changes. Nothing exists at CloudPayments before the
   * buyer pays, and Check refuses a payment for a deleted session, so this never calls the API.
   */
  async deletePayment({ data }: DeletePaymentInput): Promise<DeletePaymentOutput> {
    this.logger_.debug(`CloudPaymentsBase.deletePayment input: ${JSON.stringify(loggable(data))}`)
    return { data: (data ?? {}) as Record<string, unknown> }
  }

  async getPaymentStatus({ data }: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    const session = (data ?? {}) as Partial<CloudPaymentsSessionData>
    try {
      const client = this.getClient(await this.resolveOptions())
      const transaction = await this.findTransaction(client, session)
      if (!transaction) {
        return { status: PaymentSessionStatus.PENDING, data: session as Record<string, unknown> }
      }
      return {
        status: sessionStatusFor(transaction.Status, this.logger_),
        data: { ...session, transaction_id: transaction.TransactionId, status: transaction.Status } as Record<string, unknown>,
      }
    } catch (error) {
      throw this.fail("getPaymentStatus", error, { session_id: session.session_id ?? undefined })
    }
  }

  async retrievePayment({ data }: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    const session = (data ?? {}) as Partial<CloudPaymentsSessionData>
    try {
      const client = this.getClient(await this.resolveOptions())
      const transaction = await this.findTransaction(client, session)
      if (!transaction) {
        return { data: session as Record<string, unknown> }
      }
      return {
        data: { ...session, transaction_id: transaction.TransactionId, status: transaction.Status } as Record<string, unknown>,
      }
    } catch (error) {
      throw this.fail("retrievePayment", error, { session_id: session.session_id ?? undefined })
    }
  }

  /**
   * Pay and Confirm, from the package's own routes. The signature is checked again with this
   * instance's secret; the status decides the action; an amount or a currency other than the
   * session's gives `failed`, which Medusa ignores.
   */
  async getWebhookActionAndData(payload: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    const fields = (payload?.data ?? {}) as CloudPaymentsNotification
    // A url-encoded body carries strings, a JSON one numbers.
    const text = (value: unknown) =>
      typeof value === "string" ? value : typeof value === "number" && Number.isFinite(value) ? String(value) : undefined
    const ids = { invoice_id: text(fields.InvoiceId), transaction_id: text(fields.TransactionId) }
    this.logger_.debug(
      `CloudPaymentsBase.getWebhookActionAndData input: ${JSON.stringify({ ...ids, status: fields.Status, operation: fields.OperationType })}`
    )
    const unsupported: WebhookActionResult = { action: PaymentActions.NOT_SUPPORTED }
    try {
      const options = await this.resolveOptions()
      const signature = verifyNotification(
        { rawBody: toRawBuffer(payload?.rawData), headers: (payload?.headers ?? {}) as Record<string, string> },
        options.apiSecret
      )
      if (!signature.valid) {
        this.logger_.warn(`CloudPayments notification ${JSON.stringify(ids)} is not signed with this instance's API Secret`)
        return unsupported
      }
      const action = webhookActionFor(fields)
      if (action === PaymentActions.NOT_SUPPORTED || !ids.invoice_id) {
        this.logger_.debug(`CloudPaymentsBase.getWebhookActionAndData output: ${JSON.stringify(unsupported)}`)
        return unsupported
      }
      const session = await this.getSession(ids.invoice_id)
      const expectedAmount = session?.amount ?? (session?.data?.amount as number | undefined)
      const expectedCurrency = session?.currency_code ?? (session?.data?.currency_code as string | undefined)
      const amount = Number(fields.Amount)
      if (
        !session ||
        !sameAmount(fields.Amount, expectedAmount) ||
        !expectedCurrency ||
        String(fields.Currency ?? "").toUpperCase() !== expectedCurrency.toUpperCase()
      ) {
        this.logger_.error(
          `CloudPayments notification for transaction ${ids.transaction_id} is for ${fields.Amount} ${fields.Currency}, payment session ${ids.invoice_id} is for ${expectedAmount ?? "?"} ${expectedCurrency ?? "?"}: not processing it`
        )
        return { action: PaymentActions.FAILED, data: { session_id: ids.invoice_id, amount: Number.isFinite(amount) ? amount : 0 } }
      }
      const output: WebhookActionResult = { action, data: { session_id: ids.invoice_id, amount } }
      this.logger_.debug(`CloudPaymentsBase.getWebhookActionAndData output: ${JSON.stringify(output)}`)
      return output
    } catch (error) {
      throw this.fail("getWebhookActionAndData", error, { session_id: ids.invoice_id })
    }
  }

  /** Logs a failure handed back to Medusa, with CloudPayments' code and the Medusa ids. */
  private fail(method: string, error: unknown, ids: Record<string, string | undefined>): unknown {
    const code = error instanceof MedusaError ? error.code : undefined
    this.logger_.error(
      `CloudPaymentsBase.${method} failed: ${messageOf(error)}${code ? ` code=${code}` : ""} ${JSON.stringify(withoutUndefined(ids))}`
    )
    return error
  }
}

export default CloudPaymentsBase
