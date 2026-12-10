import {
  AbstractPaymentProvider,
  PaymentSessionStatus,
  PaymentActions,
  MedusaError,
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
import {
  Payment,
  Receipt,
  RobokassaEvent,
} from "../types"
import axios, { AxiosError } from "axios"
import { XMLParser } from 'fast-xml-parser'
import { createHash } from "crypto"
import {
  createJwt,
  createSignature,
  generateReceipt,
  stringToNumberHash
} from "../utils"
import { createTelemetryClient } from "@gorgo/telemetry"
import { getEventLogger, packageInfo, resolveIntegrationOptions, type EventLogger } from "@gorgo/medusa-integration"
import { RobokassaOptions } from "../../integration-robokassa/services/robokassa-integration"
import { ProviderKeys } from "../../../types"
import { robokassaEvents, robokassaTranslations, type RobokassaEvents } from "../journal-events"

/** The package's name and version, for the journal. */
const PACKAGE = packageInfo(__dirname)

const PaymentStateCodesMap: Record<number, PaymentSessionStatus> = {
  3: PaymentSessionStatus.PENDING,
  5: PaymentSessionStatus.PENDING,
  10: PaymentSessionStatus.CANCELED,
  20: PaymentSessionStatus.AUTHORIZED,
  50: PaymentSessionStatus.PENDING,
  60: PaymentSessionStatus.CANCELED,
  80: PaymentSessionStatus.REQUIRES_MORE,
  100: PaymentSessionStatus.CAPTURED,
}

abstract class RobokassaBase extends AbstractPaymentProvider {
  /** stdout and the integration's journal. Payment steps go there as events, request bodies stay in stdout. */
  protected log_: EventLogger<RobokassaEvents>
  /** Errors already written to the journal, so a caller rethrowing them does not write them twice. */
  private journaled_ = new WeakSet<Error>()
  protected container_: Record<string, any>
  protected instanceId_: string | null
  protected baseUrl_ = "https://auth.robokassa.ru"
  protected paymentUrl_ = `${this.baseUrl_}/Merchant/Index.aspx`
  protected getPaymentUrl_ = `${this.baseUrl_}/Merchant/WebService/Service.asmx/OpStateExt`
  protected capturePaymentUrl_ = `${this.baseUrl_}/Merchant/Payment/Confirm`
  protected cancelPaymentUrl_ = `${this.baseUrl_}/Merchant/Payment/Cancel`
  protected refundUrl_ = "https://services.robokassa.ru/RefundService/Refund/Create"
  private static telemetry_ = createTelemetryClient({ packageDir: __dirname })

  /** 
   * Validate options passed to the provider.
   */
  static validateOptions(_options: Record<string, unknown>): void {
    RobokassaBase.telemetry_.track("plugin.started")
  }

  /** 
   * Construct a new instance of the RobokassaBase provider.
   */
  constructor(container: Record<string, any>, options?: Record<string, unknown>) {
    super(container, options)
    this.container_ = container
    this.instanceId_ = (options?.id as string | undefined) ?? null
    this.log_ = getEventLogger(container, {
      integration: ProviderKeys.ROBOKASSA,
      instanceId: this.instanceId_,
      events: robokassaEvents,
      translations: robokassaTranslations,
      package: PACKAGE,
      prefix: "[Robokassa]",
    })
  }

  /** 
   * Resolve Robokassa integration options from the Medusa integration provider.
   */
  protected async resolveOptions(): Promise<RobokassaOptions> {
    return resolveIntegrationOptions({
      identifier: ProviderKeys.ROBOKASSA,
      instance_id: this.instanceId_
    })
  }

  /** 
   * Normalize payment parameters for Robokassa API request.
   */
  private normalizePaymentParameters(
    options: RobokassaOptions,
    extra?: InitiatePaymentInput
  ): Partial<Payment> {
    const res = {} as Partial<Payment>

    if (extra?.data?.SuccessUrl2)
      res.SuccessUrl2 = extra?.data?.SuccessUrl2 as Payment["SuccessUrl2"]

    if (extra?.data?.SuccessUrl2Method)
      res.SuccessUrl2Method = extra?.data?.SuccessUrl2Method as Payment["SuccessUrl2Method"]

    if (extra?.data?.FailUrl2)
      res.FailUrl2 = extra?.data?.FailUrl2 as Payment["FailUrl2"]

    if (extra?.data?.FailUrl2Method)
      res.FailUrl2Method = extra?.data?.FailUrl2Method as Payment["FailUrl2Method"]

    if (extra?.data?.EMail)
      res.EMail = extra?.data?.EMail as Payment["EMail"]

    if (extra?.data?.Culture)
      res.Culture = extra?.data?.Culture as Payment["Culture"]

    const isTest =
      extra?.data?.isTest as Payment["isTest"] ??
      (options.isTest ? "1" : undefined)
    if (isTest !== undefined) res.isTest = isTest

    const stepByStep =
      extra?.data?.StepByStep as Payment["StepByStep"] ??
      (options.capture === false ? "true" : undefined)
    if (stepByStep !== undefined) res.StepByStep = stepByStep

    return res
  }

  /**
   * Initiate a new payment.
   */
  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    this.log_.stdout.debug(
      `RobokassaBase.initiatePayment input:\n${JSON.stringify(input, null, 2)}`
    )

    const options = await this.resolveOptions()
    const sessionId = input.data?.session_id as string | undefined
    try {
      return this.buildPayment(options, input)
    } catch (e) {
      throw this.fail("initiatePayment", e, { paymentSessionId: sessionId, rethrow: true })
    }
  }

  /**
   * Build the payment link for `initiatePayment`; nothing is sent to Robokassa until the buyer opens it.
   */
  private buildPayment(options: RobokassaOptions, input: InitiatePaymentInput): InitiatePaymentOutput {
    const { amount, currency_code, context = {} } = input

    const outSum = Number(amount).toFixed(2)
    const invoiceId = stringToNumberHash(context.idempotency_key as string).toString()
    const sessionId = input.data?.session_id as string
    const cart = input.data?.cart as Record<string, any>

    const additionalParameters = this.normalizePaymentParameters(options, input)

    let receipt = {} as Receipt
    if (options.useReceipt && cart) {
      receipt = generateReceipt(
        options.taxation!,
        options.taxItemDefault!,
        options.taxShippingDefault!,
        input.data?.cart as Record<string, any>
      )
    }

    const receiptJson = JSON.stringify(receipt)

    const raw = [
      options.merchantLogin,
      outSum,
      invoiceId,
      ...(options.useReceipt ? [receiptJson] : []),
      ...(additionalParameters.StepByStep ? [additionalParameters.StepByStep] : []),
      additionalParameters.SuccessUrl2,
      additionalParameters.SuccessUrl2Method,
      additionalParameters.FailUrl2,
      additionalParameters.FailUrl2Method,
      options.isTest ? options.testPassword1 : options.password1,
      `Shp_SessionID=${sessionId}`
    ]
    const signature = createSignature(raw, options.hashAlgorithm)

    const payment: Payment = {
      MerchantLogin: options.merchantLogin,
      OutSum: outSum,
      ...(options.useReceipt ? { Receipt: receiptJson } : {}),
      InvoiceID: invoiceId,
      SignatureValue: signature,
      Shp_SessionID: sessionId,
      ...additionalParameters
    }

    const params = new URLSearchParams(payment as unknown as Record<string, string>).toString()
    const paymentUrl = `${this.paymentUrl_}?${params}`

    const output = {
      id: invoiceId,
      data: {
        paymentUrl: paymentUrl,
        ...payment
      }
    }
    this.log_.stdout.debug("RobokassaBase.initiatePayment output:\n" + JSON.stringify(output, null, 2))
    void this.log_.event(
      "payment.created",
      {
        vendor_payment_id: invoiceId,
        payment_session_id: sessionId,
        amount: Number(outSum),
        currency: currency_code,
        receipt: !!options.useReceipt,
        two_step: additionalParameters.StepByStep === "true",
        test_mode: !!additionalParameters.isTest,
      },
      { message: `Payment ${invoiceId} created for ${outSum} ${currency_code}` }
    )
    return output
  }

  /**
   * Capture an existing payment.
   */
  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    this.log_.stdout.debug(`RobokassaBase.capturePayment input:\n${JSON.stringify(input, null, 2)}`)

    const options = await this.resolveOptions()
    const invoiceId = input.data?.InvoiceID as string
    const outSum = input.data?.OutSum as string

    const raw = [
      options.merchantLogin,
      outSum,
      invoiceId,
      options.isTest ? options.testPassword1 : options.password1
    ]
    const signature = createSignature(raw, options.hashAlgorithm)

    const capturePayment: Partial<Payment> = {
      MerchantLogin: options.merchantLogin,
      InvoiceID: invoiceId,
      SignatureValue: signature,
      OutSum: outSum
    }
    const params = new URLSearchParams(capturePayment as unknown as Record<string, string>).toString()
    const capturePaymentUrl = `${this.capturePaymentUrl_}?${params}`

    try {
      const response = await axios.post(capturePaymentUrl)

      const output = { data: response.data as unknown as Record<string, unknown> }
      this.log_.stdout.debug("RobokassaBase.capturePayment output:\n" + JSON.stringify(output, null, 2))
      void this.log_.event(
        "payment.captured",
        { vendor_payment_id: invoiceId, payment_session_id: input.data?.Shp_SessionID as string | undefined, amount: Number(outSum) },
        { message: `Payment ${invoiceId} captured for ${outSum}` }
      )
      return output
    } catch (e) {
      throw this.fail("capturePayment", e, { invoiceId, paymentSessionId: input.data?.Shp_SessionID as string | undefined })
    }
  }

  /**
   * Authorize a payment by retrieving its status.
   */
  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    this.log_.stdout.debug(`RobokassaBase.authorizePayment input:\n${JSON.stringify(input, null, 2)}`)

    const options = await this.resolveOptions()
    if (options.isTest) {
      const output = {
        status: PaymentSessionStatus.AUTHORIZED,
        data: input.data ?? {},
      }
      this.log_.stdout.debug("RobokassaBase.authorizePayment output (test mode):\n" + JSON.stringify(output, null, 2))
      this.logAuthorized(input.data, output.status, true)
      return output
    }

    const output = await this.getPaymentStatus(input)
    this.log_.stdout.debug("RobokassaBase.authorizePayment output:\n" + JSON.stringify(output, null, 2))
    if (output.status === PaymentSessionStatus.AUTHORIZED || output.status === PaymentSessionStatus.CAPTURED) {
      this.logAuthorized(output.data, output.status, false)
    }
    return output
  }

  /**
   * Delete a payment.
   * Payment delete is not supported by Robokassa.
   */
  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    this.log_.stdout.debug(`RobokassaBase.deletePayment input:\n${JSON.stringify(input, null, 2)}`)

    const output = input
    this.log_.stdout.debug("RobokassaBase.deletePayment output:\n" + JSON.stringify(output, null, 2))
    return output
  }

  /**
   * Update a payment.
   * Payment update is not supported by Robokassa.
   */
  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    this.log_.stdout.debug(`RobokassaBase.updatePayment input:\n${JSON.stringify(input, null, 2)}`)

    const output = input
    this.log_.stdout.debug("RobokassaBase.updatePayment output:\n" + JSON.stringify(output, null, 2))
    return output
  }

  /**
   * Refund a payment through Robokassa's Refund API: a JWT signed with Password #3 for the payment's
   * OpKey. Robokassa processes a refund asynchronously; its request id is kept in `data.refunds`, and
   * `Refund/GetState?id=` tells how it ended. Without Password #3, or in test mode, where a payment
   * has no OpKey, nothing is sent and the journal tells the merchant to refund in the account.
   */
  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    this.log_.stdout.debug(`RobokassaBase.refundPayment input:\n${JSON.stringify(input, null, 2)}`)

    const options = await this.resolveOptions()
    const data = input.data ?? {}
    const invoiceId = data.InvoiceID as string | undefined
    const sessionId = data.Shp_SessionID as string | undefined
    const amount = RobokassaBase.toNumber(input.amount)

    if (!options.password3 || options.isTest) {
      this.logNotSupported("refundPayment", data, amount, options.password3 ? "test_mode" : "no_password3")
      this.log_.stdout.debug("RobokassaBase.refundPayment output:\n" + JSON.stringify(input, null, 2))
      return input
    }

    try {
      if (amount == null || !(amount > 0)) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, `Refund amount must be positive, got ${String(input.amount)}`)
      }
      const opKey = await this.resolveOpKey(input)
      const outSum = Number(data.OutSum)
      const partial = Number.isFinite(outSum) ? amount < outSum : true
      // A refund receipt needs the refunded items. For a full refund they are the payment's own; for
      // a partial one the provider cannot tell which items are returned, so only the money goes back.
      const invoiceItems = partial ? undefined : RobokassaBase.refundItems(data.Receipt)

      const payload = {
        OpKey: opKey,
        ...(partial ? { RefundSum: amount } : {}),
        ...(invoiceItems ? { InvoiceItems: invoiceItems } : {}),
      }
      const token = createJwt(payload, options.password3)
      const response = await axios.post(this.refundUrl_, JSON.stringify(token), {
        headers: { "Content-Type": "application/json" },
      })
      const body = response.data as { success?: boolean; message?: string | null; requestId?: string | null }
      if (!body?.success || !body.requestId) {
        throw new MedusaError(
          MedusaError.Types.UNEXPECTED_STATE,
          `Robokassa refused the refund: ${body?.message ?? "no request id returned"}`,
          body?.message ?? undefined
        )
      }

      const refunds = Array.isArray(data.refunds) ? data.refunds as unknown[] : []
      const output = {
        data: {
          ...data,
          OpKey: opKey,
          refunds: [...refunds, { requestId: body.requestId, amount, partial, receipt: !!invoiceItems }],
        },
      }
      this.log_.stdout.debug("RobokassaBase.refundPayment output:\n" + JSON.stringify(output, null, 2))
      void this.log_.event(
        "payment.refund_requested",
        { vendor_payment_id: invoiceId, payment_session_id: sessionId, amount, refund_request_id: body.requestId, partial, receipt: !!invoiceItems },
        { message: `Refund of ${amount} for payment ${invoiceId} sent to Robokassa, request ${body.requestId}` }
      )
      if (partial && options.useReceipt) {
        void this.log_.event(
          "payment.refund_without_receipt",
          { vendor_payment_id: invoiceId, payment_session_id: sessionId, amount, refund_request_id: body.requestId },
          { level: "warn", message: `Partial refund of ${amount} for payment ${invoiceId} sent without a refund receipt` }
        )
      }
      return output
    } catch (e) {
      throw this.fail("refundPayment", RobokassaBase.toMedusaError(e, "refundPayment"), { invoiceId, paymentSessionId: sessionId, rethrow: true, cause: e })
    }
  }

  /**
   * Cancel a payment. Robokassa can only release a hold (two-stage payment, `StepByStep`): that goes
   * to `Payment/Cancel`. A payment never paid has nothing to cancel at Robokassa, and the unpaid
   * link simply expires. A payment debited in one stage cannot be cancelled by API, only refunded,
   * so the journal says so.
   */
  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    this.log_.stdout.debug(`RobokassaBase.cancelPayment input:\n${JSON.stringify(input, null, 2)}`)

    const data = input.data ?? {}
    const invoiceId = data.InvoiceID as string | undefined
    const sessionId = data.Shp_SessionID as string | undefined
    const state = (data.response as { State?: { Code?: unknown } } | undefined)?.State?.Code
    const stateCode = state != null ? Number(state) : undefined
    const held = data.StepByStep === "true"

    if (!invoiceId) return input

    if (!held) {
      if (stateCode === 100 || stateCode === 50) {
        this.logNotSupported("cancelPayment", data, undefined, "paid_without_hold")
      }
      this.log_.stdout.debug("RobokassaBase.cancelPayment output:\n" + JSON.stringify(input, null, 2))
      return input
    }

    const options = await this.resolveOptions()
    if (options.isTest) {
      // Payment/Cancel works for live payments only.
      this.logNotSupported("cancelPayment", data, undefined, "test_mode")
      return input
    }
    if (stateCode !== 20) {
      // No hold was placed: the buyer never paid, there is nothing to release.
      this.log_.stdout.debug("RobokassaBase.cancelPayment output (no hold):\n" + JSON.stringify(input, null, 2))
      return input
    }

    const outSum = data.OutSum as string
    // The sum is sent but not signed: the signature is MerchantLogin::InvoiceID:Password#1, empty middle.
    const signature = createHash(options.hashAlgorithm)
      .update([options.merchantLogin, "", invoiceId, options.password1].join(":"))
      .digest("hex")
    const params = new URLSearchParams({
      MerchantLogin: options.merchantLogin,
      InvoiceID: invoiceId,
      OutSum: outSum,
      SignatureValue: signature,
    }).toString()

    try {
      const response = await axios.post(this.cancelPaymentUrl_, params, {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      })
      const body = typeof response.data === "string" ? response.data : JSON.stringify(response.data)
      if (!/success"?\s*:\s*true/i.test(body)) {
        throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `Robokassa refused to cancel the hold: ${body}`)
      }
      const output = { data: { ...data, canceled: true } }
      this.log_.stdout.debug("RobokassaBase.cancelPayment output:\n" + JSON.stringify(output, null, 2))
      void this.log_.event(
        "payment.canceled",
        { vendor_payment_id: invoiceId, payment_session_id: sessionId, amount: Number(outSum) },
        { message: `Hold on payment ${invoiceId} canceled at Robokassa` }
      )
      return output
    } catch (e) {
      throw this.fail("cancelPayment", RobokassaBase.toMedusaError(e, "cancelPayment"), { invoiceId, paymentSessionId: sessionId, rethrow: true, cause: e })
    }
  }

  /** The payment's OpKey, which the Refund API needs: from the stored OpStateExt answer, or asked anew. */
  private async resolveOpKey(input: RefundPaymentInput): Promise<string> {
    const stored = (input.data?.OpKey as string | undefined)
      ?? (input.data?.response as { Info?: { OpKey?: unknown } } | undefined)?.Info?.OpKey
    if (stored) return String(stored)
    const retrieved = await this.retrievePayment({ data: input.data })
    const opKey = (retrieved.data?.response as { Info?: { OpKey?: unknown } } | undefined)?.Info?.OpKey
    if (!opKey) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, `Robokassa returned no OpKey for payment ${input.data?.InvoiceID}`)
    }
    return String(opKey)
  }

  /**
   * Retrieve a payment.
   */
  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    this.log_.stdout.debug(`RobokassaBase.retrievePayment input:\n${JSON.stringify(input, null, 2)}`)

    const options = await this.resolveOptions()
    const invoiceId = input.data?.InvoiceID as string
    const raw = [
      options.merchantLogin,
      invoiceId,
      options.isTest ? options.testPassword2 : options.password2
    ]
    const signature = createSignature(raw, options.hashAlgorithm)

    const params = new URLSearchParams({
      MerchantLogin: options.merchantLogin,
      InvoiceID: invoiceId,
      Signature: signature,
    }).toString()

    const url = `${this.getPaymentUrl_}?${params}`

    try {
      const { data: xml } = await axios.post(url)
      const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: "@_",
      })

      const parsed = parser.parse(xml)
      const response = parsed['OperationStateResponse']

      const output = {
        data: {
          ...input.data,
          response: response
        }
      }
      this.log_.stdout.debug("RobokassaBase.retrievePayment output:\n" + JSON.stringify(output, null, 2))
      return output
    } catch (e) {
      throw this.fail("retrievePayment", e, { invoiceId, paymentSessionId: input.data?.Shp_SessionID as string | undefined })
    }
  }

  /**
   * Retrieve payment status and map it to Medusa status.
   */
  async getPaymentStatus(
    input: GetPaymentStatusInput
  ): Promise<GetPaymentStatusOutput> {
    this.log_.stdout.debug(
      `RobokassaBase.getPaymentStatus input:\n${JSON.stringify(input, null, 2)}`
    )
    const invoiceId = input.data?.InvoiceID as string | undefined
    try {
      const response = (await this.retrievePayment(input)).data?.response as { Result: { Code: string, Description: string }, State?: { Code: string } }
      if (!response || !response.Result) {
        throw new Error("Invalid response structure from Robokassa")
      }

      const result = response.Result as { Code: string, Description: string }
      const resultCode = parseInt(result.Code, 10)
      const resultDescription = result.Description
      if (resultCode !== 0) {
        throw Object.assign(new Error(`Robokassa error ${resultCode}: ${resultDescription}`), { code: String(resultCode) })
      }
      if (!response.State) {
        throw new Error("Invalid response structure from Robokassa")
      }

      const state = response.State as { Code: string }
      const paymentState = parseInt(state.Code, 10)

      const status = PaymentStateCodesMap[paymentState] ?? PaymentSessionStatus.ERROR

      const output = { status, data: { ...input.data, response } }
      this.log_.stdout.debug("RobokassaBase.getPaymentStatus output:\n" + JSON.stringify(output, null, 2))
      if (!(paymentState in PaymentStateCodesMap)) {
        void this.log_.event(
          "payment.status_unexpected",
          { vendor_payment_id: invoiceId, operation: "getPaymentStatus", state: String(state.Code) },
          { level: "warn", message: `Unknown Robokassa state ${state.Code} for payment ${invoiceId}, mapped to ${status}` }
        )
      } else {
        void this.log_.event(
          "payment.status_checked",
          { vendor_payment_id: invoiceId, operation: "getPaymentStatus", state: String(state.Code), status },
          { level: "debug", message: `Payment ${invoiceId}: state ${state.Code} -> ${status}` }
        )
      }
      return output
    } catch (e) {
      throw this.fail("getPaymentStatus", e, { invoiceId, paymentSessionId: input.data?.Shp_SessionID as string | undefined })
    }
  }

  /** 
   * Handle a webhook event from Robokassa and map it to a Medusa action. 
   */
  async getWebhookActionAndData(payload: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    this.log_.stdout.debug(
      `RobokassaBase.getWebhookActionAndData payload:\n${JSON.stringify(payload, null, 2)}`
    )

    const data = payload.data as unknown as RobokassaEvent
    const isValid = await this.isWebhookEventValid(data)
    if (!isValid) {
      // A notification without its fields, or one whose signature does not match Password #2:
      // forged, or sent for another shop or with the other mode's password.
      const reason = !data || !data.OutSum || !data.InvId || !data.SignatureValue ? "incomplete" : "bad_signature"
      void this.log_.event(
        "webhook.rejected",
        { vendor_payment_id: data?.InvId != null ? String(data.InvId) : undefined, payment_session_id: data?.Shp_SessionID, reason },
        { level: "warn", message: `Notification for payment ${data?.InvId} rejected: ${reason}` }
      )
      return {
        action: PaymentActions.NOT_SUPPORTED
      }
    }

    const sessionId = data.Shp_SessionID
    const outSum = Number(data.OutSum)

    const result = {
      action: PaymentActions.SUCCESSFUL,
      data: { session_id: sessionId, amount: outSum }
    }
    this.log_.stdout.debug("RobokassaBase.getWebhookActionAndData result:\n" + JSON.stringify(result, null, 2))
    void this.log_.event(
      "webhook.received",
      {
        vendor_payment_id: String(data.InvId),
        payment_session_id: sessionId,
        amount: outSum,
        payment_method: data.PaymentMethod,
        action: result.action,
      },
      { message: `Notification for payment ${data.InvId}: ${outSum} paid -> ${result.action}` }
    )
    return result
  }

  /** 
   * Validate a webhook event from Robokassa.
   */
  protected async isWebhookEventValid(data: RobokassaEvent): Promise<boolean> {
    const options = await this.resolveOptions()
    const incomingSignature = data.SignatureValue
    const raw = [
      data.OutSum,
      data.InvId,
      options.isTest ? options.testPassword2 : options.password2,
      `Shp_SessionID=${data.Shp_SessionID}`
    ]
    const signature = createSignature(raw, options.hashAlgorithm)

    return signature.toLowerCase() === String(incomingSignature ?? "").toLowerCase()
  }

  /**
   * The error to throw for a failed operation, written to the journal on the way: Medusa reports
   * it to whoever called, but only the journal keeps it where the merchant looks for it later. An
   * error a nested call already wrote is wrapped as before and not written again. With `rethrow`
   * the original error is thrown as it was.
   */
  protected fail(
    operation: string,
    error: unknown,
    ids: { invoiceId?: string; paymentSessionId?: string; rethrow?: boolean; cause?: unknown } = {}
  ): Error {
    const original = error as Error & { code?: string }
    const built = ids.rethrow ? original : this.buildError(`An error occurred in ${operation}`, original)
    if (this.journaled_.has(original)) {
      this.journaled_.add(built)
      return built
    }
    const source = ids.cause ?? error
    const httpStatus = axios.isAxiosError(source) ? source.response?.status : undefined
    const errorCode = axios.isAxiosError(source)
      ? source.response?.data?.code ?? source.response?.data?.message
      : original?.code
    const text = RobokassaBase.withoutSecrets(String(built?.message ?? built))
    void this.log_.event(
      "request.failed",
      {
        operation,
        vendor_payment_id: ids.invoiceId,
        payment_session_id: ids.paymentSessionId,
        http_status: httpStatus != null ? String(httpStatus) : undefined,
        error_code: errorCode != null ? String(errorCode) : undefined,
        error: text,
      },
      { level: "error", message: text }
    )
    if (built instanceof Error) this.journaled_.add(built)
    return built
  }

  /** A payment Robokassa reports as paid, or any payment in test mode, where nothing is checked. */
  private logAuthorized(data: Record<string, unknown> | undefined, status: string, testMode: boolean): void {
    const invoiceId = data?.InvoiceID as string | undefined
    const state = (data?.response as { State?: { Code?: unknown } } | undefined)?.State?.Code
    void this.log_.event(
      "payment.authorized",
      {
        vendor_payment_id: invoiceId,
        payment_session_id: data?.Shp_SessionID as string | undefined,
        state: state != null ? String(state) : undefined,
        status,
        test_mode: testMode,
      },
      { message: `Payment ${invoiceId} authorized: ${status}${testMode ? " (test mode)" : ""}` }
    )
  }

  /**
   * A refund or cancellation the provider does not send to Robokassa: Medusa records it, the money
   * stays where it is until the merchant acts in the Robokassa account. Only for a payment that was created.
   */
  private logNotSupported(
    operation: "refundPayment" | "cancelPayment",
    data: Record<string, unknown> | undefined,
    amount: number | undefined,
    reason: "no_password3" | "test_mode" | "paid_without_hold"
  ): void {
    const invoiceId = data?.InvoiceID as string | undefined
    if (!invoiceId) return
    void this.log_.event(
      "operation.not_supported",
      {
        operation,
        vendor_payment_id: invoiceId,
        payment_session_id: data?.Shp_SessionID as string | undefined,
        amount: amount != null && Number.isFinite(amount) ? amount : undefined,
        reason,
      },
      { level: "warn", message: `${operation} for payment ${invoiceId} is not sent to Robokassa (${reason}); complete it in the Robokassa account` }
    )
  }

  /** A Medusa amount (number, string or BigNumber) as a number. */
  private static toNumber(amount: unknown): number | undefined {
    if (amount == null) return undefined
    if (typeof amount === "object") {
      const value = "numeric" in (amount as object) ? (amount as { numeric: unknown }).numeric
        : "value" in (amount as object) ? (amount as { value: unknown }).value
        : undefined
      return value != null ? Number(value) : undefined
    }
    const value = Number(amount)
    return Number.isFinite(value) ? value : undefined
  }

  /** The refund receipt's items, from the payment's receipt: Robokassa's InvoiceItems, cost per unit. */
  private static refundItems(receiptJson: unknown): Record<string, unknown>[] | undefined {
    if (typeof receiptJson !== "string" || !receiptJson) return undefined
    let receipt: Receipt
    try {
      receipt = JSON.parse(receiptJson)
    } catch {
      return undefined
    }
    if (!receipt?.items?.length) return undefined
    return receipt.items.map((item) => ({
      Name: item.name,
      Quantity: item.quantity,
      Cost: item.cost ?? Number((item.sum / item.quantity).toFixed(2)),
      Tax: item.tax,
      ...(item.payment_method ? { PaymentMethod: item.payment_method } : {}),
      ...(item.payment_object ? { PaymentObject: item.payment_object } : {}),
      ...(item.nomenclature_code ? { NomenclatureCode: item.nomenclature_code } : {}),
    }))
  }

  /** A Medusa error for a failed refund or cancellation, with Robokassa's own message when it gave one. */
  private static toMedusaError(error: unknown, operation: string): MedusaError {
    if (error instanceof MedusaError) return error
    if (axios.isAxiosError(error)) {
      const status = error.response?.status
      const message = error.response?.data?.message ?? error.message
      // 400: a malformed or badly signed request; 401: a wrong Password #3 or the Refund API is off.
      const type = status === 400 || status === 401 ? MedusaError.Types.INVALID_DATA : MedusaError.Types.UNEXPECTED_STATE
      return new MedusaError(type, `An error occurred in ${operation}: ${status ?? ""} ${message}`.replace(/\s+/g, " ").trim())
    }
    return new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `An error occurred in ${operation}: ${(error as Error)?.message ?? String(error)}`)
  }

  /** Signatures and passwords that might ride along in a URL inside an error's text. */
  private static withoutSecrets(text: string): string {
    return text.replace(/(SignatureValue|Signature|Password\d?)=[^&\s]*/gi, "$1=[redacted]")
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

export default RobokassaBase
