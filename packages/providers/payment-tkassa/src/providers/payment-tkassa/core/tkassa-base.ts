import {
  AbstractPaymentProvider,
  PaymentSessionStatus,
  PaymentActions,
} from "@medusajs/framework/utils"
import {
  InitiatePaymentInput, InitiatePaymentOutput,
  CapturePaymentInput, CapturePaymentOutput,
  RefundPaymentInput, RefundPaymentOutput,
  CancelPaymentInput, CancelPaymentOutput,
  RetrievePaymentInput, RetrievePaymentOutput,
  GetPaymentStatusInput, GetPaymentStatusOutput,
  ProviderWebhookPayload, WebhookActionResult,
  AuthorizePaymentInput, AuthorizePaymentOutput,
  DeletePaymentInput, DeletePaymentOutput,
  UpdatePaymentInput, UpdatePaymentOutput,
} from "@medusajs/framework/types"
import crypto from "crypto"
import { TKassa } from "t-kassa-api"
import { components } from "t-kassa-api/openapi"
import {
  Payment,
  PaymentStatuses,
  PaymentStatusesMap,
  TkassaEvent,
} from "../types"
import { ProviderKeys } from "../../../types"
import {
  generateReceipt,
  generateRefundReceipt,
  getAmountFromSmallestUnit,
  getSmallestUnit,
} from "../utils"
import { createTelemetryClient } from "@gorgo/telemetry"
import { getEventLogger, packageInfo, resolveIntegrationOptions, type EventLogger } from "@gorgo/medusa-integration"
import { TKassaOptions } from "../../integration-tkassa/services/tkassa-integration"
import { tkassaEvents, tkassaTranslations, type TkassaEvents } from "../journal-events"

/** The package's name and version, for the journal. */
const PACKAGE = packageInfo(__dirname)

abstract class TkassaBase extends AbstractPaymentProvider {
  protected serverUrl_ = "https://securepay.tinkoff.ru"
  /** stdout and the integration's journal. Payment steps go there as events, request bodies stay in stdout. */
  protected log_: EventLogger<TkassaEvents>
  protected container_: Record<string, any>
  protected instanceId_: string | null
  private static telemetry_ = createTelemetryClient({ packageDir: __dirname })

  /** 
   * Validate options passed to the provider.
   */
  static validateOptions(_options: Record<string, unknown>): void {
    TkassaBase.telemetry_.track("plugin.started")
  }

  /** 
   * Construct a new instance of the TkassaBase provider.
   */
  constructor(container: Record<string, any>, options?: Record<string, unknown>) {
    super(container, options)
    this.container_ = container
    this.instanceId_ = (options?.id as string | undefined) ?? null
    this.log_ = getEventLogger(container, {
      integration: ProviderKeys.TKASSA,
      instanceId: this.instanceId_,
      events: tkassaEvents,
      translations: tkassaTranslations,
      package: PACKAGE,
      prefix: "[T-Kassa]",
    })
  }

  /** 
   * Resolve T-Kassa integration options from the Medusa integration provider.
   */
  protected async resolveOptions(): Promise<TKassaOptions> {
    return resolveIntegrationOptions<TKassaOptions>({
      identifier: ProviderKeys.TKASSA,
      instance_id: this.instanceId_
    })
  }

  /** 
   * Build a TKassa client from resolved options. 
   */
  protected getClient(options: TKassaOptions): TKassa {
    return new TKassa(options.terminalKey, options.password, { server: this.serverUrl_ })
  }

  /** 
   * Normalize payment parameters for T-Kassa API request.
   */
  private normalizePaymentParameters(
    extra?: Record<string, unknown>,
    capture?: boolean
  ): Partial<Payment> {
    const res = {} as Partial<Payment>

    if (extra?.SuccessURL)
      res.SuccessURL = extra?.SuccessURL as Payment["SuccessURL"]

    if (extra?.FailURL)
      res.FailURL = extra?.FailURL as Payment["FailURL"]

    if (extra?.PayType) {
      res.PayType = extra.PayType as Payment["PayType"]
    } else {
      if (capture !== undefined) {
        res.PayType = capture ? "O" : "T"
      } else {
        res.PayType = "O"
      }
    }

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
    this.log_.stdout.debug("TkassaBase.initiatePayment input:\n" + JSON.stringify({ currency_code, amount, data, context }, null, 2))

    const options = await this.resolveOptions()
    const client = this.getClient(options)
    const additionalParameters = this.normalizePaymentParameters(data, options.capture) // TODO: pass all options to normalizePaymentParameters
    const cart = data?.cart as Record<string, any>

    let receipt = {} as components["schemas"]["Receipt_FFD_105"] | components["schemas"]["Receipt_FFD_12"]

    try {
      // Get receipt data
      if (options.useReceipt && cart) {
        receipt = generateReceipt(
          options.ffdVersion!,
          options.taxation!,
          options.taxItemDefault!,
          options.taxShippingDefault!,
          cart
        )
      }

      // Init Payment
      const initPaymentParams = {
        TerminalKey: options.terminalKey,
        Password: options.password,
        Amount: getSmallestUnit(amount, currency_code),
        OrderId: data?.session_id as string,
        ...additionalParameters,
        ...(options.useReceipt ? { Receipt: receipt } : {}),
      }
      this.log_.stdout.debug("TkassaBase.initiatePayment initParams:\n" + JSON.stringify(initPaymentParams, null, 2))

      const response = await client.init(initPaymentParams)
      const paymentId = String(response.PaymentId)

      const output = { id: paymentId, data: { ...response, receipt } }
      this.log_.stdout.debug("TkassaBase.initiatePayment output:\n" + JSON.stringify(output, null, 2))
      if (this.declined("initiatePayment", response, paymentId)) return output
      void this.log_.event(
        "payment.created",
        {
          vendor_payment_id: paymentId,
          payment_session_id: data?.session_id as string | undefined,
          amount: getAmountFromSmallestUnit(initPaymentParams.Amount, "RUB"),
          status: response.Status,
          receipt: !!options.useReceipt,
        },
        { message: `Payment ${paymentId} created for ${amount} ${currency_code}` }
      )
      return output
    } catch (e) {
      throw this.fail("initiatePayment", "An error occurred in initiatePayment", e)
    }
  }

  /**
   * Capture an existing payment.
   */
  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    this.log_.stdout.debug(`TkassaBase.capturePayment input:\n${JSON.stringify(input, null, 2)}`)

    const options = await this.resolveOptions()
    const client = this.getClient(options)
    const paymentId = input.data?.PaymentId as string

    try {
      const response = await client.confirm({
        TerminalKey: options.terminalKey,
        Password: options.password,
        PaymentId: paymentId
      })

      const output = { data: { ...response, receipt: input.data?.receipt } }
      this.log_.stdout.debug("TkassaBase.capturePayment output:\n" + JSON.stringify(output, null, 2))
      if (this.declined("capturePayment", response, paymentId)) return output
      void this.log_.event(
        "payment.captured",
        { vendor_payment_id: paymentId, payment_session_id: input.data?.OrderId as string | undefined, status: response.Status },
        { message: `Payment ${paymentId} captured: ${response.Status}` }
      )
      return output
    } catch (e) {
      throw this.fail("capturePayment", "An error occurred in capturePayment", e, paymentId)
    }
  }

  /**
   * Authorize a payment by retrieving its status.
   */
  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    this.log_.stdout.debug(`TkassaBase.authorizePayment input:\n${JSON.stringify(input, null, 2)}`)

    const output = await this.getPaymentStatus(input)
    this.log_.stdout.debug("TkassaBase.authorizePayment output:\n" + JSON.stringify(output, null, 2))
    return output
  }

  /**
   * Delete a payment.
   * Payment delete is not supported by T-Kassa.
   */
  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    this.log_.stdout.debug(`TkassaBase.deletePayment input:\n${JSON.stringify(input, null, 2)}`)

    const output = input
    this.log_.stdout.debug("TkassaBase.deletePayment output:\n" + JSON.stringify(output, null, 2))
    return output
  }

  /**
   * Update a payment.
   * Payment update is not supported by T-Kassa.
   */
  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    this.log_.stdout.debug(`TkassaBase.updatePayment input:\n${JSON.stringify(input, null, 2)}`)


    const output = input
    this.log_.stdout.debug("TkassaBase.updatePayment output:\n" + JSON.stringify(output, null, 2))
    return output
  }

  /**
   * Refund a payment.
   */
  async refundPayment({
    amount,
    data,
  }: RefundPaymentInput): Promise<RefundPaymentOutput> {
    this.log_.stdout.debug(`TkassaBase.refundPayment input:\n${JSON.stringify({ amount, data }, null, 2)}`)

    const options = await this.resolveOptions()
    const client = this.getClient(options)
    const paymentId = data?.PaymentId as string
    const amountValue = typeof amount === 'object' && 'value' in amount
      ? amount.value
      : typeof amount === 'string' || typeof amount === 'number'
        ? amount
        : ""
    const initialReceipt = data?.receipt as components["schemas"]["Receipt_FFD_105"] | components["schemas"]["Receipt_FFD_12"] | undefined
    try {
      // A refund receipt is built from the payment's own; a payment made without one has none to build from.
      const receipt = initialReceipt?.Items?.length
        ? generateRefundReceipt(amount, data?.OrderId as string, initialReceipt)
        : undefined
      const response = await client.cancel({
        TerminalKey: options.terminalKey,
        Password: options.password,
        PaymentId: paymentId,
        ...(receipt && getSmallestUnit(amount, 'RUB') !== data?.amount ? { Receipt: receipt } : {}), // TODO: to remove hardcoded currency?
        ...(amountValue
          ? { Amount: getSmallestUnit(Number(amountValue), 'RUB') } // TODO: to remove hardcoded currency?
          : {})
      })

      const output = { data: { ...response, receipt: data?.receipt } }
      this.log_.stdout.debug("TkassaBase.refundPayment output:\n" + JSON.stringify(output, null, 2))
      if (this.declined("refundPayment", response, paymentId)) return output
      void this.log_.event(
        "payment.refunded",
        { vendor_payment_id: paymentId, payment_session_id: data?.OrderId as string | undefined, amount: amountValue ? Number(amountValue) : undefined, status: response.Status },
        { message: `Payment ${paymentId} refunded${amountValue ? ` for ${amountValue}` : ""}: ${response.Status}` }
      )
      return output
    } catch (e) {
      throw this.fail("refundPayment", "An error occurred in refundPayment", e, paymentId)
    }
  }

  /**
   * Cancel an existing payment.
   */
  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    this.log_.stdout.debug(`TkassaBase.cancelPayment input:\n${JSON.stringify(input, null, 2)}`)

    const options = await this.resolveOptions()
    const client = this.getClient(options)
    const paymentId = input.data?.PaymentId as string

    try {
      const response = await client.cancel({
        TerminalKey: options.terminalKey,
        Password: options.password,
        PaymentId: paymentId
      })

      const output = { data: { ...response, receipt: input.data?.receipt } }
      this.log_.stdout.debug("TkassaBase.cancelPayment output:\n" + JSON.stringify(output, null, 2))
      if (this.declined("cancelPayment", response, paymentId)) return output
      void this.log_.event(
        "payment.canceled",
        { vendor_payment_id: paymentId, payment_session_id: input.data?.OrderId as string | undefined, status: response.Status },
        { message: `Payment ${paymentId} canceled: ${response.Status}` }
      )
      return output
    } catch (e) {
      throw this.fail("cancelPayment", "An error occurred in cancelPayment", e, paymentId)
    }
  }

  /**
   * Retrieve a payment.
   */
  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    this.log_.stdout.debug(`TkassaBase.retrievePayment input:\n${JSON.stringify(input, null, 2)}`)

    const options = await this.resolveOptions()
    const client = this.getClient(options)
    const paymentId = input.data?.PaymentId as string

    try {
      const response = await client.getState({
        TerminalKey: options.terminalKey,
        Password: options.password,
        PaymentId: paymentId
      })

      const output = { data: { ...response, receipt: input.data?.receipt } }
      this.log_.stdout.debug("TkassaBase.retrievePayment output:\n" + JSON.stringify(output, null, 2))
      return output
    } catch (e) {
      throw this.fail("retrievePayment", "An error occurred in retrievePayment", e, paymentId)
    }
  }

  /**
   * Retrieve payment status and map it to Medusa status.
   */
  async getPaymentStatus(
    input: GetPaymentStatusInput
  ): Promise<GetPaymentStatusOutput> {
    this.log_.stdout.debug(
      `TkassaProvider.getPaymentStatus input:\n${JSON.stringify(input, null, 2)}`
    )

    const paymentId = input.data?.PaymentId
    if (!paymentId || typeof paymentId !== 'string') {
      throw this.fail(
        "getPaymentStatus",
        "No payment ID provided while getting payment status",
        new Error("No payment ID provided")
      )
    }

    const options = await this.resolveOptions()
    const client = this.getClient(options)

    try {
      const response = await client.getState({
        TerminalKey: options.terminalKey,
        Password: options.password,
        PaymentId: paymentId,
      })

      const status = response.Status as keyof typeof PaymentStatuses

      const output = {
        status: PaymentStatusesMap[status] ?? PaymentSessionStatus.ERROR,
        data: { ...response as unknown as Record<string, unknown>, receipt: input.data?.receipt },
      }
      this.log_.stdout.debug("TkassaBase.getPaymentStatus output:\n" + JSON.stringify(output, null, 2))
      return output
    } catch (e: any) {
      throw this.fail("getPaymentStatus", "An error occurred in getPaymentStatus", e, paymentId)
    }
  }

  /** 
   * Handle a webhook event from T-Kassa and map it to a Medusa action. 
   */
  async getWebhookActionAndData(webhookData: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    this.log_.stdout.debug(
      `TkassaProvider.getWebhookActionAndData payload:\n${JSON.stringify(webhookData, null, 2)}`
    )

    const data = webhookData.data as unknown as TkassaEvent

    const isValid = await this.isWebhookEventValid(webhookData)
    if (!isValid) {
      // A notification without its fields, or one whose token does not match the terminal's password:
      // forged, or sent for another terminal.
      const reason = !data || !data.Status || !data.OrderId || !data.Amount ? "incomplete" : "bad_token"
      void this.log_.event(
        "webhook.rejected",
        { vendor_payment_id: data?.PaymentId != null ? String(data.PaymentId) : undefined, payment_session_id: data?.OrderId, reason },
        { level: "warn", message: `Webhook for payment ${data?.PaymentId} rejected: ${reason}` }
      )
      return {
        action: PaymentActions.NOT_SUPPORTED
      }
    }

    const result = {
      action: PaymentStatusesMap[PaymentStatuses[data.Status]] ?? PaymentSessionStatus.ERROR,
      data: {
        session_id: data.OrderId,
        amount: getAmountFromSmallestUnit(data.Amount, "RUB") // TODO: to remove hardcoded currency?
      }
    }
    this.log_.stdout.debug("TkassaBase.getWebhookActionAndData result:\n" + JSON.stringify(result, null, 2))
    void this.log_.event(
      "webhook.received",
      { vendor_payment_id: String(data.PaymentId), payment_session_id: data.OrderId, status: data.Status, action: result.action },
      { message: `Webhook for payment ${data.PaymentId}: ${data.Status} -> ${result.action}` }
    )
    return result
  }

  /** 
   * Validate a webhook event from T-Kassa by checking its token.
   */
  protected async isWebhookEventValid(payload: ProviderWebhookPayload["payload"]): Promise<boolean> {
    const data = payload.data as unknown as TkassaEvent

    if (!data || !data.Status || !data.OrderId || !data.Amount) {
      return false
    }

    const options = await this.resolveOptions()
    const incomingToken = data.Token
    const requiredKeys = [
      "TerminalKey", "OrderId", "Success", "Status", "PaymentId",
      "ErrorCode", "Amount", "CardId", "Pan", "ExpDate"
    ]

    const params: Record<string, string> = {}

    for (const key of requiredKeys) {
      const value = data[key]
      params[key] = String(value)
    }
    params["Password"] = options.password
    const sortedKeys = Object.keys(params).sort()
    let concat = ""
    for (const key of sortedKeys) {
      concat += params[key]
    }
    const hash = crypto.createHash("sha256").update(concat).digest("hex")
    const valid = incomingToken === hash
    return valid
  }

  /**
   * The error to throw for a failed operation, written to the journal on the way: Medusa reports
   * it to whoever called, but only the journal keeps it where the merchant looks for it later.
   */
  protected fail(operation: string, message: string, error: unknown, paymentId?: string): Error {
    const built = this.buildError(message, error as Error)
    // `t-kassa-api` puts the terminal key and password into the text of some of its errors.
    built.message = TkassaBase.withoutSecrets(built.message)
    void this.log_.event(
      "request.failed",
      { operation, vendor_payment_id: paymentId, error: built.message },
      { level: "error", message: built.message }
    )
    return built
  }

  /**
   * T-Kassa answers a refused request with HTTP 200 and `Success: false`, which `t-kassa-api` does
   * not throw on. The provider goes on as before; the refusal is written to the journal, and the
   * method skips its success event.
   */
  protected declined(operation: string, response: unknown, paymentId?: string): boolean {
    const answer = response as { Success?: boolean; ErrorCode?: string; Message?: string; Details?: string } | undefined
    if (answer?.Success !== false) return false
    const error = [answer.Message, answer.Details].filter(Boolean).join(". ") || "T-Kassa refused the request"
    void this.log_.event(
      "request.failed",
      { operation, vendor_payment_id: paymentId, error_code: answer.ErrorCode, error },
      { level: "error", message: `${operation} refused by T-Kassa (${answer.ErrorCode}): ${error}` }
    )
    return true
  }

  private static withoutSecrets(text: string): string {
    return text.replace(/(Password|TerminalKey)\s*=\s*[^,\s]*/g, "$1 = [redacted]")
  }

  /**
   * Helper to build errors with additional context.
   */
  protected buildError(message: string, error: Error): Error {
    const errorDetails =
      "raw" in error ? (error.raw as any) : error

    return new Error(
      `${message}: ${error.message}. ${"detail" in errorDetails ? errorDetails.detail : ""
        }`.trim()
    )
  }
}

export default TkassaBase
