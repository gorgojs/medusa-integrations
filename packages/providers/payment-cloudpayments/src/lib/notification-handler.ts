import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules, PaymentActions, PaymentEvents } from "@medusajs/framework/utils"
import { processPaymentWorkflow } from "@medusajs/medusa/core-flows"
import { ProviderKeys } from "../types"
import {
  CHECK_CODES,
  CheckCode,
  CloudPaymentsNotification,
  CloudPaymentsNotificationKind,
  NOTIFICATION_PRIVATE_FIELDS,
} from "../types/cloudpayments"
import { sameAmount } from "../utils/amounts"
import { hmacBase64 } from "../utils/signature"
import { CloudPaymentsInstance, findInstanceBySignature, listCloudPaymentsInstances, sameInstance } from "./integration"

/** A notification as the route received it. */
export type NotificationInput = {
  /** The parsed body: url-encoded by default, JSON when the dashboard is set to it. */
  fields: CloudPaymentsNotification
  /** The body exactly as it arrived, kept by `preserveRawBody`. */
  rawBody: Buffer | string | undefined | null
  headers: Record<string, string | string[] | undefined>
}

/** What the route answers: the HTTP status and the `code` CloudPayments reads. */
export type NotificationAnswer = { status: number; code: CheckCode }

type NotifiedSession = {
  id: string
  provider_id: string
  amount: number | string | null
  currency_code: string | null
  status: string | null
  data: Record<string, unknown> | null
}

const OK: NotificationAnswer = { status: 200, code: CHECK_CODES.OK }
const UNSIGNED: NotificationAnswer = { status: 401, code: CHECK_CODES.REJECTED }
const FAILED: NotificationAnswer = { status: 500, code: CHECK_CODES.REJECTED }

const PROVIDER_PREFIX = `pp_${ProviderKeys.CLOUDPAYMENTS}_`

/** Actions the core webhook subscriber does not run the workflow for (`subscribers/payment-webhook.js:49-62`). */
const SKIPPED_ACTIONS = new Set<string>([
  PaymentActions.NOT_SUPPORTED,
  PaymentActions.CANCELED,
  PaymentActions.FAILED,
  PaymentActions.REQUIRES_MORE,
  PaymentActions.PENDING_AUTHORIZATION,
  PaymentActions.PENDING,
])

/** A field as a string: url-encoded bodies carry strings, JSON ones numbers. */
function field(fields: CloudPaymentsNotification, name: string): string | undefined {
  const value = fields[name]
  if (typeof value === "string") {
    return value
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value)
  }
  return undefined
}

/** The notification without card data, the card token and the buyer's contacts, for logs and events. */
export function redactNotification(fields: CloudPaymentsNotification): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields ?? {}).filter(([key]) => !NOTIFICATION_PRIVATE_FIELDS.has(key)))
}

function idsOf(fields: CloudPaymentsNotification) {
  return { transaction_id: field(fields, "TransactionId"), invoice_id: field(fields, "InvoiceId") }
}

function header(headers: NotificationInput["headers"], name: string): string | undefined {
  const value = headers?.[name.toLowerCase()] ?? headers?.[name]
  return Array.isArray(value) ? value[0] : value
}

/**
 * Finds the instance that signed the notification. The debug line carries the signatures that came
 * and the one computed with each secret, never the secret itself.
 */
async function signedBy(
  container: MedusaContainer,
  kind: CloudPaymentsNotificationKind,
  input: NotificationInput,
  logger: Logger
): Promise<CloudPaymentsInstance | null> {
  const instances = await listCloudPaymentsInstances(container)
  const request = { rawBody: input.rawBody, headers: input.headers ?? {} }
  const found = findInstanceBySignature(instances, request)
  const raw = input.rawBody ? Buffer.from(input.rawBody) : undefined
  logger.debug(
    `CloudPayments ${kind} notification signature: ${JSON.stringify({
      content_hmac: header(request.headers, "Content-HMAC"),
      x_content_hmac: header(request.headers, "X-Content-HMAC"),
      computed: raw?.length
        ? instances.map((instance) => ({
            instance: instance.instanceId,
            content_hmac: hmacBase64(raw, instance.options.apiSecret),
          }))
        : [],
      matched: found ? { instance: found.instance.instanceId, header: found.matched } : null,
    })}`
  )
  if (!found) {
    logger.warn(
      `CloudPayments ${kind} notification ${JSON.stringify(idsOf(input.fields))} is not signed by any configured instance: refused`
    )
    return null
  }
  return found.instance
}

async function readSession(container: MedusaContainer, sessionId: string | undefined): Promise<NotifiedSession | null> {
  if (!sessionId) {
    return null
  }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "payment_session",
    fields: ["id", "provider_id", "amount", "currency_code", "status", "data"],
    filters: { id: sessionId },
  })
  return ((data as NotifiedSession[])[0] ?? null) as NotifiedSession | null
}

function logInput(logger: Logger, kind: CloudPaymentsNotificationKind, fields: CloudPaymentsNotification): void {
  logger.debug(`CloudPayments ${kind} notification: ${JSON.stringify(redactNotification(fields))}`)
}

/**
 * Check comes before the charge and is never repeated: anything but `0` declines the payment. It
 * reads only Medusa's database, so it answers fast and charges nothing on a stale or foreign session.
 */
export async function handleCheck(container: MedusaContainer, input: NotificationInput): Promise<NotificationAnswer> {
  const logger: Logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const fields = input.fields ?? {}
  const ids = idsOf(fields)
  logInput(logger, "check", fields)
  const decline = (code: CheckCode, reason: string): NotificationAnswer => {
    logger.warn(`CloudPayments check ${JSON.stringify(ids)} declined with code ${code}: ${reason}`)
    return { status: 200, code }
  }
  try {
    const instance = await signedBy(container, "check", input, logger)
    if (!instance) {
      return UNSIGNED
    }
    const session = await readSession(container, ids.invoice_id)
    if (!session) {
      return decline(CHECK_CODES.WRONG_INVOICE, "no payment session with this InvoiceId")
    }
    if (!session.provider_id?.startsWith(PROVIDER_PREFIX)) {
      return decline(CHECK_CODES.REJECTED, `the session belongs to ${session.provider_id}`)
    }
    if (!sameInstance(session.data?.instance_id as string | null | undefined, instance.instanceId)) {
      return decline(CHECK_CODES.REJECTED, `the session belongs to another CloudPayments instance than ${instance.instanceId}`)
    }
    const accountId = field(fields, "AccountId")
    if (accountId && accountId !== session.data?.account_id) {
      return decline(CHECK_CODES.WRONG_ACCOUNT, "AccountId is not the session's customer")
    }
    const currency = field(fields, "Currency")?.toUpperCase()
    if (!sameAmount(fields.Amount, session.amount) || !currency || currency !== session.currency_code?.toUpperCase()) {
      return decline(
        CHECK_CODES.WRONG_AMOUNT,
        `${field(fields, "Amount")} ${currency} against the session's ${session.amount} ${session.currency_code}`
      )
    }
    if (session.status !== "pending") {
      return decline(CHECK_CODES.REJECTED, `the session is ${session.status}`)
    }
    logger.debug(`CloudPayments check ${JSON.stringify(ids)} accepted`)
    return OK
  } catch (error) {
    logger.error(`CloudPayments check ${JSON.stringify(ids)} failed: ${(error as Error)?.message}`)
    return { status: 200, code: CHECK_CODES.REJECTED }
  }
}

async function emitWebhookFailed(
  container: MedusaContainer,
  logger: Logger,
  provider: string,
  fields: CloudPaymentsNotification,
  error: unknown
): Promise<void> {
  const e = error as { name?: string; message?: string; type?: string; code?: string } | undefined
  try {
    await container.resolve(Modules.EVENT_BUS).emit({
      name: PaymentEvents.WEBHOOK_FAILED,
      data: {
        provider,
        payload: { data: redactNotification(fields) },
        error: { name: e?.name, message: e?.message, type: e?.type, code: e?.code },
      },
    })
  } catch (emitError) {
    logger.error(`Failed to emit ${PaymentEvents.WEBHOOK_FAILED}: ${(emitError as Error)?.message}`)
  }
}

/**
 * Pay and Confirm: the money is already charged. A notification that cannot become an order is
 * answered `0` and logged, because any other code makes CloudPayments repeat it a hundred times
 * (К4). Only a failed workflow answers `13`, so CloudPayments delivers it again.
 */
export async function handlePayment(
  container: MedusaContainer,
  kind: Extract<CloudPaymentsNotificationKind, "pay" | "confirm">,
  input: NotificationInput
): Promise<NotificationAnswer> {
  const logger: Logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const fields = input.fields ?? {}
  const ids = idsOf(fields)
  logInput(logger, kind, fields)

  let session: NotifiedSession | null
  try {
    const instance = await signedBy(container, kind, input, logger)
    if (!instance) {
      return UNSIGNED
    }
    session = await readSession(container, ids.invoice_id)
  } catch (error) {
    logger.error(`CloudPayments ${kind} notification ${JSON.stringify(ids)} failed: ${(error as Error)?.message}`)
    return FAILED
  }
  if (!session || !session.provider_id?.startsWith(PROVIDER_PREFIX)) {
    logger.error(
      `CloudPayments ${kind} notification for transaction ${ids.transaction_id} names payment session ${ids.invoice_id}, ` +
        `${session ? `which belongs to ${session.provider_id}` : "which does not exist"}: no order is created for it`
    )
    return OK
  }

  try {
    const paymentModule = container.resolve(Modules.PAYMENT)
    const event = await paymentModule.getWebhookActionAndData({
      provider: session.provider_id,
      payload: { data: fields as Record<string, unknown>, rawData: input.rawBody as string | Buffer, headers: input.headers as Record<string, unknown> },
    })
    if (!event.data?.session_id || SKIPPED_ACTIONS.has(event.action)) {
      logger.info(`CloudPayments ${kind} notification ${JSON.stringify(ids)} gave "${event.action}": nothing to process`)
      return OK
    }
    await processPaymentWorkflow(container).run({ input: event })
    logger.info(
      `CloudPayments ${kind} notification ${JSON.stringify(ids)} processed as "${event.action}" for session ${session.id}`
    )
    return OK
  } catch (error) {
    logger.error(
      `CloudPayments ${kind} notification ${JSON.stringify(ids)} for session ${session.id} failed: ${(error as Error)?.message}`
    )
    await emitWebhookFailed(container, logger, session.provider_id, fields, error)
    return FAILED
  }
}

/**
 * Fail, Refund and Cancel change nothing in Medusa. A declined card leaves the session for another
 * try in the widget; a refund or a void made in the dashboard does not reach Medusa.
 */
export async function handleLogOnly(
  container: MedusaContainer,
  kind: Extract<CloudPaymentsNotificationKind, "fail" | "refund" | "cancel">,
  input: NotificationInput
): Promise<NotificationAnswer> {
  const logger: Logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const fields = input.fields ?? {}
  const ids = idsOf(fields)
  logInput(logger, kind, fields)
  try {
    const instance = await signedBy(container, kind, input, logger)
    if (!instance) {
      return UNSIGNED
    }
  } catch (error) {
    logger.error(`CloudPayments ${kind} notification ${JSON.stringify(ids)} failed: ${(error as Error)?.message}`)
    return FAILED
  }
  if (kind === "fail") {
    logger.info(
      `CloudPayments payment ${JSON.stringify(ids)} was declined: ReasonCode ${field(fields, "ReasonCode")} ${field(fields, "Reason") ?? ""}`.trim()
    )
  } else {
    logger.debug(
      `CloudPayments ${kind} notification ${JSON.stringify({ ...ids, payment_transaction_id: field(fields, "PaymentTransactionId"), amount: field(fields, "Amount") })} logged only`
    )
  }
  return OK
}
