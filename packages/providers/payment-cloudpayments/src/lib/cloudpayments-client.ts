import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { Logger } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import {
  CLOUDPAYMENTS_API_URL,
  CloudPaymentsDeclineModel,
  CloudPaymentsEnvelope,
  CloudPaymentsJsonData,
  CloudPaymentsRefundModel,
  CloudPaymentsTransaction,
  KktReceiptRequest,
} from "../types/cloudpayments"

export const CLOUDPAYMENTS_TIMEOUT_MS = 30_000
export const CLOUDPAYMENTS_RETRY_DELAY_MS = 1_000

const PACKAGE_NAME = "@gorgo/medusa-payment-cloudpayments"

/** The version of this package, read from its `package.json` both in `src` and in the build. */
function packageVersion(): string {
  let dir = __dirname
  for (let depth = 0; depth < 8; depth++) {
    const file = path.join(dir, "package.json")
    if (existsSync(file)) {
      try {
        const pkg = JSON.parse(readFileSync(file, "utf8")) as { name?: string; version?: string }
        if (pkg.name === PACKAGE_NAME && pkg.version) {
          return pkg.version
        }
      } catch {
        // an unreadable package.json higher up is not ours
      }
    }
    dir = path.dirname(dir)
  }
  return "0.0.0"
}

export const CLOUDPAYMENTS_USER_AGENT = `GorgoMedusaCloudPayments/${packageVersion()}`

export type CloudPaymentsCredentials = {
  publicId: string
  apiSecret: string
}

export type CloudPaymentsClientDeps = {
  logger: Logger
  /** Replaced in tests. */
  fetch?: typeof fetch
  /** The pause before the one retry, replaced in tests. */
  retryDelayMs?: number
  timeoutMs?: number
}

/** A CloudPayments API failure, carrying the vendor's fields next to Medusa's error type. */
export class CloudPaymentsApiError extends MedusaError {
  readonly operation: string
  /** The HTTP status, absent for a timeout or a dropped connection. */
  readonly status?: number
  /** CloudPayments' `Message`. */
  readonly vendorMessage?: string
  readonly reasonCode?: number
  readonly cardHolderMessage?: string

  constructor(
    type: string,
    message: string,
    fields: {
      operation: string
      status?: number
      code?: string
      vendorMessage?: string
      reasonCode?: number
      cardHolderMessage?: string
    }
  ) {
    super(type, message, fields.code)
    this.operation = fields.operation
    this.status = fields.status
    this.vendorMessage = fields.vendorMessage
    this.reasonCode = fields.reasonCode
    this.cardHolderMessage = fields.cardHolderMessage
  }
}

type CallOptions = {
  /** `X-Request-ID`. Every call that moves money has one; CloudPayments keeps its result an hour. */
  key?: string
  /** Read-only calls are retried without a key. */
  readOnly?: boolean
}

type RawResponse = {
  status: number
  body: CloudPaymentsEnvelope<unknown> | undefined
}

/** A failure worth one retry: no answer at all, or `429` while the site's request slots are full. */
class RetryableFailure extends Error {
  constructor(
    readonly status: number | undefined,
    readonly reason: string
  ) {
    super(reason)
  }
}

function hasModel(body: CloudPaymentsEnvelope<unknown> | undefined): boolean {
  return !!body?.Model && typeof body.Model === "object"
}

function declineOf(body: CloudPaymentsEnvelope<unknown> | undefined): CloudPaymentsDeclineModel {
  return hasModel(body) ? (body!.Model as CloudPaymentsDeclineModel) : {}
}

function toNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

/**
 * Runs one CloudPayments call with `debug` logs around it. The logs carry the operation, the Medusa
 * ids passed in, the HTTP status, `Success`, `TransactionId` and `ReasonCode`: never the API Secret,
 * the `Authorization` header, a card token, card data, an email or a phone.
 */
export async function callCloudPayments<T>(
  logger: Logger,
  operation: string,
  ids: Record<string, string | number | undefined | null>,
  call: () => Promise<T>
): Promise<T> {
  const known = Object.fromEntries(Object.entries(ids).filter(([, value]) => value !== undefined && value !== null))
  logger.debug(`CloudPaymentsClient.${operation} request: ${JSON.stringify(known)}`)
  try {
    const result = await call()
    const model = (result ?? {}) as { TransactionId?: number; Status?: string; ReasonCode?: number }
    logger.debug(
      `CloudPaymentsClient.${operation} response: ${JSON.stringify({
        TransactionId: model.TransactionId,
        Status: model.Status,
        ReasonCode: model.ReasonCode,
      })}`
    )
    return result
  } catch (error) {
    const failure = error as CloudPaymentsApiError
    logger.debug(
      `CloudPaymentsClient.${operation} error: ${JSON.stringify({
        status: failure?.status,
        code: failure?.code,
        reasonCode: failure?.reasonCode,
        message: failure?.vendorMessage ?? failure?.message,
      })}`
    )
    throw error
  }
}

export type TokenChargeRequest = {
  Amount: number
  Currency: string
  AccountId: string
  Token: string
  InvoiceId: string
  Description?: string
  Email?: string
  JsonData?: CloudPaymentsJsonData
  /** 0 the buyer started the payment, 1 the merchant did (D, "Оплата по токену"). */
  TrInitiatorCode: 0 | 1
}

export type TokenChargeResult = {
  /** `false` is a declined transaction, not a failed request: the reason is in the transaction. */
  success: boolean
  transaction: CloudPaymentsTransaction
  message: string | null
}

export type CloudPaymentsClient = ReturnType<typeof createCloudPaymentsClient>

/**
 * A CloudPayments API client on `fetch`, one per integration instance. Basic Auth with the Public
 * ID and the API Secret, JSON bodies, a 30-second timeout and one retry after a second when the
 * call is read-only or carries an `X-Request-ID` (D, "Принцип работы", "Идемпотентность API").
 */
export function createCloudPaymentsClient(credentials: CloudPaymentsCredentials, deps: CloudPaymentsClientDeps) {
  const doFetch = deps.fetch ?? globalThis.fetch
  const logger = deps.logger
  const retryDelayMs = deps.retryDelayMs ?? CLOUDPAYMENTS_RETRY_DELAY_MS
  const timeoutMs = deps.timeoutMs ?? CLOUDPAYMENTS_TIMEOUT_MS
  const authorization = `Basic ${Buffer.from(`${credentials.publicId}:${credentials.apiSecret}`, "utf8").toString("base64")}`

  async function send(operation: string, pathname: string, body: unknown, options: CallOptions): Promise<RawResponse> {
    const headers: Record<string, string> = {
      Authorization: authorization,
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": CLOUDPAYMENTS_USER_AGENT,
    }
    if (options.key) {
      headers["X-Request-ID"] = options.key
    }
    let response: Response
    try {
      response = await doFetch(`${CLOUDPAYMENTS_API_URL}${pathname}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body ?? {}),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      throw new RetryableFailure(undefined, (error as Error)?.name === "TimeoutError" ? "timeout" : "connection failed")
    }
    if (response.status === 429) {
      throw new RetryableFailure(429, "too many requests")
    }
    const text = await response.text()
    let parsed: CloudPaymentsEnvelope<unknown> | undefined
    try {
      parsed = text ? (JSON.parse(text) as CloudPaymentsEnvelope<unknown>) : undefined
    } catch {
      parsed = undefined
    }
    if (response.status === 401) {
      throw new CloudPaymentsApiError(
        MedusaError.Types.UNAUTHORIZED,
        `CloudPayments ${operation} failed: the Public ID or the API Secret is wrong (401)`,
        { operation, status: 401, code: "cloudpayments_401" }
      )
    }
    if (response.status >= 500) {
      throw new CloudPaymentsApiError(
        MedusaError.Types.UNEXPECTED_STATE,
        `CloudPayments ${operation} failed with HTTP ${response.status}`,
        { operation, status: response.status, code: `cloudpayments_${response.status}`, vendorMessage: parsed?.Message ?? undefined }
      )
    }
    if (!parsed || typeof parsed !== "object" || typeof parsed.Success !== "boolean") {
      logger.warn(`CloudPaymentsClient.${operation}: HTTP ${response.status} with a body that is not CloudPayments JSON`)
      throw new CloudPaymentsApiError(
        MedusaError.Types.UNEXPECTED_STATE,
        `CloudPayments ${operation} returned a response this version cannot read (HTTP ${response.status})`,
        { operation, status: response.status, code: `cloudpayments_${response.status}` }
      )
    }
    return { status: response.status, body: parsed }
  }

  async function request(operation: string, pathname: string, body: unknown, options: CallOptions): Promise<RawResponse> {
    const retryable = options.readOnly || !!options.key
    try {
      return await send(operation, pathname, body, options)
    } catch (error) {
      if (!(error instanceof RetryableFailure)) {
        throw error
      }
      if (retryable) {
        logger.debug(`CloudPaymentsClient.${operation}: ${error.reason}, retrying once`)
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
        try {
          return await send(operation, pathname, body, options)
        } catch (retryError) {
          if (!(retryError instanceof RetryableFailure)) {
            throw retryError
          }
          error = retryError
        }
      }
      const failure = error as RetryableFailure
      throw new CloudPaymentsApiError(
        MedusaError.Types.UNEXPECTED_STATE,
        `CloudPayments ${operation} failed: ${failure.reason}`,
        {
          operation,
          status: failure.status,
          code: failure.status ? `cloudpayments_${failure.status}` : "cloudpayments_unreachable",
        }
      )
    }
  }

  /** `Success: false` is an error, with the decline reason when the response carries one (К7). */
  function failed(operation: string, raw: RawResponse): CloudPaymentsApiError {
    const decline = declineOf(raw.body)
    const vendorMessage = raw.body?.Message ?? decline.Reason ?? undefined
    const reason = [vendorMessage, decline.ReasonCode ? `ReasonCode ${decline.ReasonCode}` : undefined]
      .filter(Boolean)
      .join(", ")
    return new CloudPaymentsApiError(
      MedusaError.Types.INVALID_DATA,
      `CloudPayments ${operation} was declined${reason ? `: ${reason}` : ""}`,
      {
        operation,
        status: raw.status,
        code: "cloudpayments_declined",
        vendorMessage,
        reasonCode: toNumber(decline.ReasonCode),
        cardHolderMessage: decline.CardHolderMessage,
      }
    )
  }

  function requireKey(operation: string, key: string | undefined): string {
    if (!key) {
      throw new MedusaError(
        MedusaError.Types.INVALID_ARGUMENT,
        `CloudPayments ${operation} needs an idempotency key, the call was not sent`
      )
    }
    return key
  }

  async function write<TModel>(operation: string, pathname: string, body: unknown, key: string): Promise<TModel | undefined> {
    const raw = await request(operation, pathname, body, { key: requireKey(operation, key) })
    if (raw.body?.Success !== true) {
      throw failed(operation, raw)
    }
    return raw.body.Model as TModel | undefined
  }

  /**
   * A transaction lookup. A declined transaction may come back as `Success: false` with the
   * transaction in `Model` (D, "Проверка статуса платежа": "либо об успешной, либо об отклонённой"),
   * so a `Model` with a `TransactionId` is the answer whatever `Success` says.
   */
  function transactionOf(operation: string, raw: RawResponse): CloudPaymentsTransaction {
    const model = raw.body?.Model as Partial<CloudPaymentsTransaction> | undefined
    if (model && typeof model.TransactionId === "number") {
      return model as CloudPaymentsTransaction
    }
    throw failed(operation, raw)
  }

  return {
    /** `POST /test`: checks the keys (D, "Тестовый метод"). */
    async test(): Promise<void> {
      await callCloudPayments(logger, "test", {}, async () => {
        const raw = await request("test", "/test", {}, { readOnly: true })
        if (raw.body?.Success !== true) {
          throw failed("test", raw)
        }
      })
    },

    /** `POST /payments/get` (D, "Просмотр транзакции"). */
    async getPayment(transactionId: number): Promise<CloudPaymentsTransaction> {
      return callCloudPayments(logger, "getPayment", { transactionId }, async () => {
        const raw = await request("getPayment", "/payments/get", { TransactionId: transactionId }, { readOnly: true })
        return transactionOf("getPayment", raw)
      })
    },

    /**
     * `POST /payments/find`: the last operation with this invoice id, or `null` when there is none
     * (D, "Проверка статуса платежа").
     */
    async findPayment(invoiceId: string): Promise<CloudPaymentsTransaction | null> {
      return callCloudPayments(logger, "findPayment", { invoiceId }, async () => {
        const raw = await request("findPayment", "/payments/find", { InvoiceId: invoiceId }, { readOnly: true })
        if (!hasModel(raw.body) && raw.body?.Success === false && /not\s*found/i.test(raw.body.Message ?? "")) {
          return null
        }
        return transactionOf("findPayment", raw)
      })
    },

    /** `POST /payments/confirm` of a two-stage payment (D, "Подтверждение оплаты"). */
    async confirm(input: { transactionId: number; amount: number; jsonData?: CloudPaymentsJsonData }, key: string): Promise<void> {
      await callCloudPayments(logger, "confirm", { transactionId: input.transactionId, key }, async () => {
        await write("confirm", "/payments/confirm", {
          TransactionId: input.transactionId,
          Amount: input.amount,
          ...(input.jsonData ? { JsonData: input.jsonData } : {}),
        }, key)
      })
    },

    /** `POST /payments/void`: releases a hold (D, "Отмена оплаты"). */
    async void(transactionId: number, key: string): Promise<void> {
      await callCloudPayments(logger, "void", { transactionId, key }, async () => {
        await write("void", "/payments/void", { TransactionId: transactionId }, key)
      })
    },

    /** `POST /payments/refund`, returning the refund's own transaction id (D, "Возврат денег"). */
    async refund(
      input: { transactionId: number; amount: number; jsonData?: CloudPaymentsJsonData },
      key: string
    ): Promise<CloudPaymentsRefundModel> {
      return callCloudPayments(logger, "refund", { transactionId: input.transactionId, key }, async () => {
        const model = await write<CloudPaymentsRefundModel>("refund", "/payments/refund", {
          TransactionId: input.transactionId,
          Amount: input.amount,
          ...(input.jsonData ? { JsonData: input.jsonData } : {}),
        }, key)
        if (!model || typeof model.TransactionId !== "number") {
          throw new CloudPaymentsApiError(
            MedusaError.Types.UNEXPECTED_STATE,
            "CloudPayments refund succeeded without the refund's transaction id",
            { operation: "refund", code: "cloudpayments_no_refund_id" }
          )
        }
        return model
      })
    },

    /** `POST /kkt/receipt`: a separate receipt, the settlement one after shipping (K). */
    async createReceipt(body: KktReceiptRequest, key: string): Promise<{ receiptId?: string }> {
      return callCloudPayments(logger, "createReceipt", { invoiceId: body.InvoiceId, key }, async () => {
        const model = await write<{ Id?: string }>("createReceipt", "/kkt/receipt", body, key)
        return { receiptId: model?.Id }
      })
    },

    /**
     * `POST /payments/tokens/charge` or `/auth` (D, "Оплата по токену"). A declined charge is a
     * result, not an error: the transaction says why.
     */
    async chargeToken(body: TokenChargeRequest, scheme: "charge" | "auth", key: string): Promise<TokenChargeResult> {
      return callCloudPayments(logger, `chargeToken.${scheme}`, { invoiceId: body.InvoiceId, key }, async () => {
        const operation = `chargeToken.${scheme}`
        const raw = await request(operation, `/payments/tokens/${scheme}`, body, { key: requireKey(operation, key) })
        const transaction = transactionOf(operation, raw)
        return { success: raw.body?.Success === true, transaction, message: raw.body?.Message ?? null }
      })
    },
  }
}
