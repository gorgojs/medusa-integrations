import {
  YooCheckout,
  ICapturePayment,
  IConfirmationWithoutData,
  ICreatePayment,
  ICreateRefund,
  IReceipt,
  PaymentStatuses,
  Payment,
  Refund,
  WebHookEvents
} from "../../../lib/yookassa-client"
import axios, { AxiosError } from "axios"
import {
  AbstractPaymentProvider,
  PaymentSessionStatus,
  PaymentActions,
  BigNumber,
} from "@medusajs/framework/utils"
import {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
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
  ProviderWebhookPayload,
  WebhookActionResult,
  RefundPaymentInput,
  RefundPaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  RetrievePaymentOutput,
  RetrievePaymentInput,
} from "@medusajs/framework/types"
import { createTelemetryClient } from "@gorgo/telemetry"
import {
  buildReceiptTemplate,
  buildRefundReceiptSimple,
  generateReceipt,
  formatCurrency
} from "../utils"
import { PaymentOptions, YookassaEvent, TaxSystemCode, VatCode } from "../types"
import { ProviderKeys } from "../../../types"
import { getEventLogger, packageInfo, resolveIntegrationOptions, type EventLogger } from "@gorgo/medusa-integration"
import { yookassaEvents, yookassaTranslations, type YookassaEvents } from "../journal-events"

/** The package's name and version, for the journal. */
const PACKAGE = packageInfo(__dirname)
import { YookassaOptions } from "../../integration-yookassa/services/yookassa-integration"

abstract class YookassaBase extends AbstractPaymentProvider {
  /** stdout and the integration's journal. Payment steps go there as events, request bodies stay in stdout. */
  protected log_: EventLogger<YookassaEvents>
  protected container_: Record<string, any>
  protected instanceId_: string | null
  private static telemetry_ = createTelemetryClient({ packageDir: __dirname })

  /** 
   * Validate options passed to the provider.
   */
  static validateOptions(_options: Record<string, unknown>): void {
    YookassaBase.telemetry_.track("plugin.started")
  }

  /** 
   * Construct a new instance of the YookassaBase provider.
   */
  protected constructor(container: Record<string, any>, options?: Record<string, unknown>) {
    // @ts-ignore
    super(...arguments)

    this.container_ = container
    this.instanceId_ = (options?.id as string | undefined) ?? null
    this.log_ = getEventLogger(container, {
      integration: ProviderKeys.YOOKASSA,
      instanceId: this.instanceId_,
      events: yookassaEvents,
      translations: yookassaTranslations,
      package: PACKAGE,
      prefix: "[YooKassa]",
    })
  }

  abstract get paymentOptions(): PaymentOptions

  /** 
   * Resolve YooKassa integration options from the Medusa integration provider.
   */
  protected async resolveOptions(): Promise<YookassaOptions> {
    return resolveIntegrationOptions<YookassaOptions>({
      identifier: ProviderKeys.YOOKASSA,
      instance_id: this.instanceId_
    })
  }

  /** 
   * Build a YooKassa client from resolved options. 
   */
  protected getClient(options: YookassaOptions): YooCheckout {
    return new YooCheckout({ shopId: options.shopId, secretKey: options.secretKey })
  }

  /** 
   * Normalize payment parameters for YooKassa API request.
   */
  private normalizePaymentParameters(
    options: YookassaOptions,
    extra?: Record<string, unknown>
  ): Partial<ICreatePayment> {
    const res = {} as Partial<ICreatePayment>

    res.description =
      extra?.description as string ??
      options.paymentDescription

    res.capture =
      extra?.capture as boolean ??
      this.paymentOptions.capture ??
      options.capture

    res.payment_method_data = this.paymentOptions?.payment_method_data

    res.confirmation = extra?.confirmation as IConfirmationWithoutData | undefined

    return res
  }

  /**
   * Initiate a new payment.
   */
  async initiatePayment({
    currency_code,
    amount,
    data,
    context,
  }: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    this.log_.stdout.debug(`YookassaBase.initiatePayment input:\n${JSON.stringify({ currency_code, amount, data, context }, null, 2)}`)

    const options = await this.resolveOptions()
    const client = this.getClient(options)
    const cart = data?.cart as Record<string, any>
    const additionalParameters = this.normalizePaymentParameters(options, data)

    let receipt = {} as IReceipt
    if (options.useReceipt && cart) {
      try {
        receipt = generateReceipt(
          options.taxSystemCode as TaxSystemCode | undefined,
          options.taxItemDefault as VatCode,
          options.taxShippingDefault as VatCode,
          cart
        )
      } catch (e: Error | unknown) {
        const error = e instanceof Error ? e.message : String(e)
        void this.log_.event(
          "receipt.skipped",
          { payment_session_id: data?.session_id as string | undefined, cart_id: cart?.id, error },
          { level: "warn", message: `Receipt generation failed for cart ${cart?.id}: ${error}. Skipping receipt generation.` }
        )
      }
    }
    const receiptTemplate = buildReceiptTemplate(receipt)
    const createPayload: ICreatePayment = {
      amount: {
        value: String(Number(amount).toFixed(2)),
        currency: currency_code.toUpperCase(),
      },
      metadata: {
        session_id: data?.session_id as string,
        receip_tmp: receiptTemplate
      },
      ...additionalParameters,
      ...(options.useReceipt && receipt?.items?.length ? { receipt } : {}),
    }

    try {
      const response = await client.createPayment(createPayload, context?.idempotency_key)
      const paymentId = "id" in response ? response.id : (data?.session_id as string)

      const output = {
        id: paymentId,
        data: response as unknown as Record<string, unknown>,
      }
      this.log_.stdout.debug(`YookassaBase.initiatePayment output:\n${JSON.stringify(output, null, 2)}`)
      const created = response as Payment
      void this.log_.event(
        "payment.created",
        {
          vendor_payment_id: paymentId,
          payment_session_id: data?.session_id as string | undefined,
          amount: Number(createPayload.amount.value),
          currency: createPayload.amount.currency,
          status: created?.status,
          receipt: !!createPayload.receipt,
        },
        { message: `Payment ${paymentId} created for ${createPayload.amount.value} ${createPayload.amount.currency}` }
      )

      return output
    } catch (e) {
      throw this.fail("initiatePayment", "An error occurred in initiatePayment", e)
    }
  }

  /**
   * Get payment status.
   */
  async getPaymentStatus(
    input: GetPaymentStatusInput
  ): Promise<GetPaymentStatusOutput> {
    this.log_.stdout.debug(`YookassaBase.getPaymentStatus input:\n${JSON.stringify(input, null, 2)}`)

    const id = input.data?.id as string
    if (!id) {
      throw this.fail(
        "getPaymentStatus",
        "No payment ID provided while getting payment status",
        new Error("No payment ID provided")
      )
    }

    const options = await this.resolveOptions()
    const client = this.getClient(options)

    try {
      const payment = await client.getPayment(id)
      const paymentData = payment as unknown as Record<string, unknown>

      let output: GetPaymentStatusOutput
      switch (payment.status) {
        case PaymentStatuses.pending:
          output = { status: PaymentSessionStatus.PENDING, data: paymentData }
          break
        case PaymentStatuses.canceled:
          output = { status: PaymentSessionStatus.CANCELED, data: paymentData }
          break
        case PaymentStatuses.waiting_for_capture:
          output = { status: PaymentSessionStatus.AUTHORIZED, data: paymentData }
          break
        case PaymentStatuses.succeeded:
          output = { status: PaymentSessionStatus.CAPTURED, data: paymentData }
          break
        default:
          output = { status: PaymentSessionStatus.PENDING, data: paymentData }
      }
      this.log_.stdout.debug(`YookassaBase.getPaymentStatus output:\n${JSON.stringify(output, null, 2)}`)

      return output
    } catch (e) {
      throw this.fail("getPaymentStatus", "An error occurred in getPaymentStatus", e, id)
    }
  }

  /**
   * Capture an existing payment.
   */
  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    this.log_.stdout.debug(`YookassaBase.capturePayment input:\n${JSON.stringify(input, null, 2)}`)

    const payment = input.data as unknown as Payment

    if (payment.status === PaymentStatuses.succeeded)
      return { data: input }

    const options = await this.resolveOptions()
    const client = this.getClient(options)

    const payload: ICapturePayment = {
      amount: payment.amount
    }
    const idempotencyKey = input.context?.idempotency_key
    try {
      const response = await client.capturePayment(payment.id, payload, idempotencyKey)

      const output = { data: response as unknown as Record<string, unknown> }
      this.log_.stdout.debug(`YookassaBase.capturePayment output:\n${JSON.stringify(output, null, 2)}`)
      const captured = (response as Payment)?.amount ?? payment.amount
      void this.log_.event(
        "payment.captured",
        { vendor_payment_id: payment.id, payment_session_id: payment.metadata?.session_id, amount: Number(captured?.value), currency: captured?.currency },
        { message: `Payment ${payment.id} captured for ${captured?.value} ${captured?.currency}` }
      )

      return output
    } catch (e) {
      throw this.fail("capturePayment", "An error occurred in capturePayment", e, payment.id)
    }
  }

  /**
   * Authorize a payment by retrieving its status.
   */
  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    this.log_.stdout.debug(`YookassaBase.authorizePayment input:\n${JSON.stringify(input, null, 2)}`)

    const output = await this.getPaymentStatus(input)
    this.log_.stdout.debug(`YookassaBase.authorizePayment output:\n${JSON.stringify(output, null, 2)}`)

    return output
  }

  /**
   * Cancel an existing payment.
   */
  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    this.log_.stdout.debug(`YookassaBase.cancelPayment input:\n${JSON.stringify(input, null, 2)}`)

    const paymentId = input.data?.id as string
    const idempotencyKey = input.context?.idempotency_key

    const options = await this.resolveOptions()
    const client = this.getClient(options)

    try {
      const response = await client.cancelPayment(paymentId, idempotencyKey)

      const output = { data: response as unknown as Record<string, unknown> }
      this.log_.stdout.debug(`YookassaBase.cancelPayment output:\n${JSON.stringify(output, null, 2)}`)
      void this.log_.event("payment.canceled", { vendor_payment_id: paymentId, payment_session_id: (input.data?.metadata as Record<string, string> | undefined)?.session_id }, { message: `Payment ${paymentId} canceled` })

      return output
    } catch (e) {
      throw this.fail("cancelPayment", "An error occurred in cancelPayment", e, paymentId)
    }
  }

  /**
   * Retrieve a payment.
   */
  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    this.log_.stdout.debug(`YookassaBase.retrievePayment input:\n${JSON.stringify(input, null, 2)}`)

    const options = await this.resolveOptions()
    const client = this.getClient(options)

    try {
      const payment = await client.getPayment(input.data?.id as string)

      const output = { data: payment as unknown as Record<string, unknown> }
      this.log_.stdout.debug(`YookassaBase.retrievePayment output:\n${JSON.stringify(output, null, 2)}`)

      return output
    } catch (e) {
      throw this.fail("retrievePayment", "An error occurred in retrievePayment", e, input.data?.id as string | undefined)
    }
  }

  /**
   * Refund a payment.
   */
  async refundPayment({
    amount,
    data,
    context,
  }: RefundPaymentInput): Promise<RefundPaymentOutput> {
    this.log_.stdout.debug(`YookassaBase.refundPayment input:\n${JSON.stringify({ amount, data, context }, null, 2)}`)

    const payment = data as unknown as Payment
    const id = payment?.id
    if (!id) {
      throw this.fail(
        "refundPayment",
        "No payment ID provided while refunding payment",
        new Error("No payment ID provided")
      )
    }

    const options = await this.resolveOptions()
    const client = this.getClient(options)

    const refundAmount = formatCurrency(
      new BigNumber(amount).numeric.toString(),
      payment?.amount?.currency
    )
    const receipt = buildRefundReceiptSimple(refundAmount, payment.metadata.receip_tmp)

    const payload: ICreateRefund = {
      payment_id: id,
      amount: {
        value: new BigNumber(amount).numeric.toString(),
        currency: payment?.amount?.currency,
      },
      ...(options.useReceipt && refundAmount !== payment?.amount?.value ? { receipt: receipt } : {}),
    }

    try {
      await client.createRefund(payload, context?.idempotency_key)

      const output = await this.retrievePayment({ data })
      this.log_.stdout.debug(`YookassaBase.refundPayment output:\n${JSON.stringify(output, null, 2)}`)
      void this.log_.event(
        "payment.refunded",
        { vendor_payment_id: id, payment_session_id: payment.metadata?.session_id, amount: Number(payload.amount.value), currency: payload.amount.currency },
        { message: `Payment ${id} refunded for ${payload.amount.value} ${payload.amount.currency}` }
      )

      return output
    } catch (e) {
      throw this.fail("refundPayment", "An error occurred in refundPayment", e, id)
    }
  }

  /**
   * Delete a payment.
   * Payment deletion is not supported by YooKassa.
   */
  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    this.log_.stdout.debug(`YookassaBase.deletePayment input:\n${JSON.stringify(input, null, 2)}`)

    const output = input
    this.log_.stdout.debug(`YookassaBase.deletePayment output:\n${JSON.stringify(output, null, 2)}`)

    return output
  }

  /**
   * Update a payment.
   * Payment update is not supported by YooKassa.
   */
  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    this.log_.stdout.debug(`YookassaBase.updatePayment input:\n${JSON.stringify(input, null, 2)}`)

    const output = input
    this.log_.stdout.debug(`YookassaBase.updatePayment output:\n${JSON.stringify(output, null, 2)}`)

    return output
  }

  /**
   * Process webhook event and map it to Medusa action.
   */
  async getWebhookActionAndData(webhookData: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    this.log_.stdout.debug(`YookassaBase.getWebhookActionAndData payload:\n${JSON.stringify(webhookData, null, 2)}`)

    const { event, object } = webhookData.data as unknown as YookassaEvent
    const objectId = (object as Payment | Refund | undefined)?.id

    const isValid = await this.isWebhookEventValid(webhookData)
    if (!isValid) {
      // The notification does not match the object's state at YooKassa: forged, or overtaken by a later one.
      void this.log_.event(
        "webhook.rejected",
        { vendor_payment_id: objectId, notification: event },
        { level: "warn", message: `Webhook ${event} for ${objectId} does not match its status at YooKassa, ignored` }
      )
      return {
        action: PaymentActions.NOT_SUPPORTED
      }
    }

    let result: WebhookActionResult
    switch (event) {
      case WebHookEvents["payment.succeeded"]:
        result = {
          action: PaymentActions.SUCCESSFUL,
          data: {
            session_id: (object as Payment).metadata.session_id,
            amount: (object as Payment).amount.value,
          }
        }
        break
      case WebHookEvents["payment.waiting_for_capture"]:
        result = {
          action: PaymentActions.AUTHORIZED,
          data: {
            session_id: (object as Payment).metadata.session_id,
            amount: (object as Payment).amount.value,
          },
        }
        break
      case WebHookEvents["payment.canceled"]:
        result = {
          action: PaymentActions.CANCELED,
          data: {
            session_id: (object as Payment).metadata.session_id,
            amount: (object as Payment).amount.value,
          },
        }
        break
      default:
        result = {
          action: PaymentActions.NOT_SUPPORTED
        }
    }
    this.log_.stdout.debug(`YookassaBase.getWebhookActionAndData result:\n${JSON.stringify(result, null, 2)}`)
    void this.log_.event(
      "webhook.received",
      {
        vendor_payment_id: objectId,
        payment_session_id: (object as Payment | undefined)?.metadata?.session_id,
        notification: event,
        action: result.action,
      },
      { message: `Webhook ${event} for ${objectId}: ${result.action}` }
    )

    return result
  }

  /**
   * Validate Webhook event
   * @param {object} webhookData - the data of the webhook request: req.body
   * @returns {boolean} - stutus of validation
   */
  protected async isWebhookEventValid(webhookData: ProviderWebhookPayload["payload"]): Promise<boolean> {
    const [object, status] = (webhookData.data.event as YookassaEvent["event"]).split('.');

    const options = await this.resolveOptions()
    const client = this.getClient(options)

    try {
      switch (object) {
        case "payment":
          const payment = await client.getPayment((webhookData.data.object as Payment).id)
          return payment.status === status
        case "refund":
          const refund = await client.getRefund((webhookData.data.object as Refund).id)
          return refund.status === status
        default:
          return false
      }
    } catch (e) {
      throw this.fail(
        "isWebhookEventValid",
        `An error occurred in isWebhookEventValid when validating a ${object}`,
        e,
        (webhookData.data.object as Payment | Refund | undefined)?.id
      )
    }
  }

  /**
   * The error to throw for a failed operation, written to the journal on the way: Medusa reports
   * it to whoever called, but only the journal keeps it where the merchant looks for it later.
   */
  protected fail(operation: string, message: string, error: unknown, paymentId?: string): Error {
    const built = this.buildError(message, error as Error)
    const httpStatus = axios.isAxiosError(error) ? error.response?.status : undefined
    void this.log_.event(
      "request.failed",
      {
        operation,
        vendor_payment_id: paymentId,
        http_status: httpStatus != null ? String(httpStatus) : undefined,
        error: built.message,
      },
      { level: "error", message: built.message }
    )
    return built
  }

  /**
   * Helper to build errors with additional context.
   */
  protected buildError(message: string, error: Error | AxiosError): Error {
    if (axios.isAxiosError(error)) {
      return new Error(
        `${message}: ${error.response?.status} ${error.response?.data?.code} - ${error.response?.data?.description}`.trim()
      )
    }
    return new Error(
      `${message}: ${error.message}`.trim()
    )
  }
}

export default YookassaBase
