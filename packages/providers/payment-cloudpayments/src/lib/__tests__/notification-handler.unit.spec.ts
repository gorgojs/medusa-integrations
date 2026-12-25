const runWorkflow = jest.fn()
jest.mock("@medusajs/medusa/core-flows", () => ({
  processPaymentWorkflow: jest.fn(() => ({ run: runWorkflow })),
}))

import { ContainerRegistrationKeys, Modules, PaymentActions, PaymentEvents } from "@medusajs/framework/utils"
import { INTEGRATION_MODULE } from "@gorgo/medusa-integration"
import { makeLogger, makeProvider, sessionData } from "../../providers/payment-cloudpayments/core/__tests__/test-utils"
import { handleCheck, handleLogOnly, handlePayment, NotificationInput } from "../notification-handler"
import { NOTIFIED_SESSION_ID, payFields, signed } from "./notification-fixtures"

const SECRET_ONE = "secret_of_site_one"
const SECRET_TWO = "secret_of_site_two"
const PROVIDER_ONE = "pp_cloudpayments_one"
const PROVIDER_TWO = "pp_cloudpayments_two"

type Instance = { instanceId: string; apiSecret: string | undefined; provider: string }

function setup(
  options: {
    instances?: Instance[]
    session?: Record<string, unknown> | null
  } = {}
) {
  const instances = options.instances ?? [
    { instanceId: "one", apiSecret: SECRET_ONE, provider: PROVIDER_ONE },
    { instanceId: "two", apiSecret: SECRET_TWO, provider: PROVIDER_TWO },
  ]
  const session =
    options.session === null
      ? null
      : {
          id: NOTIFIED_SESSION_ID,
          provider_id: PROVIDER_ONE,
          amount: 1300,
          currency_code: "rub",
          status: "pending",
          data: sessionData({ instance_id: "one" }),
          ...options.session,
        }
  const logger = makeLogger()

  // One real payment provider per instance, each reading its own secret, as the payment module holds them.
  const providers = Object.fromEntries(
    instances.map(({ apiSecret, provider: id }) => {
      const { provider } = makeProvider({ apiSecret })
      provider.logger_ = logger
      provider.getSession = jest.fn().mockResolvedValue(session)
      return [id, provider]
    })
  )
  const paymentModule = {
    getWebhookActionAndData: jest.fn(({ provider, payload }) => providers[provider].getWebhookActionAndData(payload)),
  }
  const query = { graph: jest.fn().mockResolvedValue({ data: session ? [session] : [] }) }
  const eventBus = { emit: jest.fn() }
  const integration = {
    listUiDescriptors: jest.fn(() => [
      { identifier: "tkassa", instanceId: "default" },
      ...instances.map(({ instanceId }) => ({ identifier: "cloudpayments", instanceId })),
    ]),
    getResolvedOptions: jest.fn(async (_identifier: string, instanceId: string) => {
      const instance = instances.find((i) => i.instanceId === instanceId)
      return { options: { publicId: "pk", apiSecret: instance?.apiSecret } }
    }),
  }
  const services: Record<string, unknown> = {
    [ContainerRegistrationKeys.LOGGER]: logger,
    [ContainerRegistrationKeys.QUERY]: query,
    [Modules.PAYMENT]: paymentModule,
    [Modules.EVENT_BUS]: eventBus,
    [INTEGRATION_MODULE]: integration,
  }
  const container = {
    resolve: jest.fn((key: string) => {
      if (!(key in services)) throw new Error(`no ${key}`)
      return services[key]
    }),
  } as any
  return { container, logger, paymentModule, query, eventBus, integration }
}

function request(fields: Record<string, string>, secret = SECRET_ONE): NotificationInput {
  const { raw, headers } = signed(fields, secret)
  return { fields, rawBody: raw, headers }
}

/** Everything the handler wrote to the log, at any level. */
function logText(logger: ReturnType<typeof makeLogger>): string {
  return ["debug", "info", "warn", "error"].flatMap((level) => logger[level].mock.calls.map((c: unknown[]) => c.join(" "))).join("\n")
}

beforeEach(() => {
  runWorkflow.mockReset()
  runWorkflow.mockResolvedValue({ result: {} })
})

describe("handleCheck", () => {
  const check = (overrides: Record<string, string | undefined> = {}) =>
    request(payFields({ Status: undefined, OperationType: "Payment", ...overrides }))

  it("answers 0 to a pending session with the same amount, currency and customer", async () => {
    const { container, paymentModule } = setup()
    await expect(handleCheck(container, check())).resolves.toEqual({ status: 200, code: 0 })
    expect(paymentModule.getWebhookActionAndData).not.toHaveBeenCalled()
    expect(runWorkflow).not.toHaveBeenCalled()
  })

  it("answers 0 without an AccountId, as for a guest", async () => {
    const { container } = setup({ session: { data: sessionData({ instance_id: "one", account_id: null }) } })
    await expect(handleCheck(container, check({ AccountId: undefined }))).resolves.toEqual({ status: 200, code: 0 })
  })

  it("answers 10 without an InvoiceId", async () => {
    const { container, query } = setup()
    await expect(handleCheck(container, check({ InvoiceId: undefined }))).resolves.toEqual({ status: 200, code: 10 })
    expect(query.graph).not.toHaveBeenCalled()
  })

  it("answers 10 to a session that is gone", async () => {
    const { container } = setup({ session: null })
    await expect(handleCheck(container, check())).resolves.toEqual({ status: 200, code: 10 })
  })

  it("answers 13 to another provider's session", async () => {
    const { container } = setup({ session: { provider_id: "pp_tkassa_tkassa" } })
    await expect(handleCheck(container, check())).resolves.toEqual({ status: 200, code: 13 })
  })

  it("answers 13 to a session of another CloudPayments instance", async () => {
    const { container } = setup({ session: { provider_id: PROVIDER_TWO, data: sessionData({ instance_id: "two" }) } })
    await expect(handleCheck(container, check())).resolves.toEqual({ status: 200, code: 13 })
  })

  it("answers 11 when the AccountId is not the session's customer", async () => {
    const { container } = setup()
    await expect(handleCheck(container, check({ AccountId: "cus_other" }))).resolves.toEqual({ status: 200, code: 11 })
  })

  it("answers 12 when the amount differs", async () => {
    const { container } = setup()
    await expect(handleCheck(container, check({ Amount: "1299.99" }))).resolves.toEqual({ status: 200, code: 12 })
  })

  it("answers 12 when the currency differs", async () => {
    const { container } = setup()
    await expect(handleCheck(container, check({ Currency: "USD" }))).resolves.toEqual({ status: 200, code: 12 })
  })

  it("answers 13 to a session that is no longer pending", async () => {
    const { container } = setup({ session: { status: "authorized" } })
    await expect(handleCheck(container, check())).resolves.toEqual({ status: 200, code: 13 })
  })

  it("answers 401 and 13 to a notification no instance signed", async () => {
    const { container, query } = setup()
    await expect(handleCheck(container, request(payFields(), "forged"))).resolves.toEqual({ status: 401, code: 13 })
    expect(query.graph).not.toHaveBeenCalled()
  })

  it("answers 13 on an internal error", async () => {
    const { container, query, logger } = setup()
    query.graph.mockRejectedValue(new Error("database is down"))
    await expect(handleCheck(container, check())).resolves.toEqual({ status: 200, code: 13 })
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("database is down"))
  })
})

describe("handlePayment", () => {
  it("runs the payment workflow and answers 0", async () => {
    const { container, paymentModule } = setup()
    await expect(handlePayment(container, "pay", request(payFields()))).resolves.toEqual({ status: 200, code: 0 })
    expect(paymentModule.getWebhookActionAndData).toHaveBeenCalledWith(expect.objectContaining({ provider: PROVIDER_ONE }))
    expect(runWorkflow).toHaveBeenCalledWith({
      input: { action: PaymentActions.SUCCESSFUL, data: { session_id: NOTIFIED_SESSION_ID, amount: 1300 } },
    })
  })

  it("answers 0 to a repeated notification too", async () => {
    const { container } = setup()
    const pay = request(payFields())
    await handlePayment(container, "pay", pay)
    await expect(handlePayment(container, "pay", pay)).resolves.toEqual({ status: 200, code: 0 })
    expect(runWorkflow).toHaveBeenCalledTimes(2)
  })

  it("runs the workflow for a Confirm without OperationType", async () => {
    const { container } = setup()
    const confirm = request(payFields({ OperationType: undefined }))
    await expect(handlePayment(container, "confirm", confirm)).resolves.toEqual({ status: 200, code: 0 })
    expect(runWorkflow).toHaveBeenCalledTimes(1)
  })

  it("answers 0 to a wrong amount without running the workflow, and logs an error (К4)", async () => {
    const { container, logger } = setup()
    await expect(handlePayment(container, "pay", request(payFields({ Amount: "1.00" })))).resolves.toEqual({
      status: 200,
      code: 0,
    })
    expect(runWorkflow).not.toHaveBeenCalled()
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("1001"))
  })

  it("answers 401 and 13 to a notification no instance signed", async () => {
    const { container, query, logger } = setup()
    await expect(handlePayment(container, "pay", request(payFields(), "forged"))).resolves.toEqual({
      status: 401,
      code: 13,
    })
    expect(query.graph).not.toHaveBeenCalled()
    expect(runWorkflow).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalled()
  })

  it("skips an instance with an empty API Secret (К3)", async () => {
    const { container, integration } = setup({
      instances: [{ instanceId: "one", apiSecret: "", provider: PROVIDER_ONE }],
    })
    await expect(handlePayment(container, "pay", request(payFields(), ""))).resolves.toEqual({ status: 401, code: 13 })
    expect(integration.getResolvedOptions).toHaveBeenCalledWith("cloudpayments", "one")
    expect(runWorkflow).not.toHaveBeenCalled()
  })

  it("hands a second site's notification to the provider of the session", async () => {
    const { container, paymentModule } = setup({
      session: { provider_id: PROVIDER_TWO, data: sessionData({ instance_id: "two" }) },
    })
    await expect(handlePayment(container, "pay", request(payFields(), SECRET_TWO))).resolves.toEqual({
      status: 200,
      code: 0,
    })
    expect(paymentModule.getWebhookActionAndData).toHaveBeenCalledWith(expect.objectContaining({ provider: PROVIDER_TWO }))
    expect(runWorkflow).toHaveBeenCalledTimes(1)
  })

  it("does not run the workflow when the session's provider was not the signer", async () => {
    const { container } = setup()
    // Signed by site two, but the session belongs to site one: its provider refuses the signature.
    await expect(handlePayment(container, "pay", request(payFields(), SECRET_TWO))).resolves.toEqual({
      status: 200,
      code: 0,
    })
    expect(runWorkflow).not.toHaveBeenCalled()
  })

  it("answers 0 and logs an error when the session is gone", async () => {
    const { container, logger, paymentModule } = setup({ session: null })
    await expect(handlePayment(container, "pay", request(payFields()))).resolves.toEqual({ status: 200, code: 0 })
    expect(paymentModule.getWebhookActionAndData).not.toHaveBeenCalled()
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("1001"))
  })

  it("answers 0 and logs an error for another provider's session", async () => {
    const { container, logger } = setup({ session: { provider_id: "pp_tkassa_tkassa" } })
    await expect(handlePayment(container, "pay", request(payFields()))).resolves.toEqual({ status: 200, code: 0 })
    expect(runWorkflow).not.toHaveBeenCalled()
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("pp_tkassa_tkassa"))
  })

  it("answers 500 and 13 when the workflow fails, and emits payment.webhook_failed", async () => {
    const { container, eventBus, logger } = setup()
    runWorkflow.mockRejectedValue(Object.assign(new Error("cart is locked"), { type: "conflict" }))
    await expect(handlePayment(container, "pay", request(payFields()))).resolves.toEqual({ status: 500, code: 13 })
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("cart is locked"))
    expect(eventBus.emit).toHaveBeenCalledWith({
      name: PaymentEvents.WEBHOOK_FAILED,
      data: expect.objectContaining({
        provider: PROVIDER_ONE,
        error: expect.objectContaining({ message: "cart is locked", type: "conflict" }),
      }),
    })
    const event = JSON.stringify(eventBus.emit.mock.calls[0][0])
    expect(event).not.toContain("tk_secret_card_token")
    expect(event).not.toContain("424242")
    expect(event).not.toContain("buyer@example.com")
  })

  it("still answers 500 when the event cannot be emitted", async () => {
    const { container, eventBus, logger } = setup()
    runWorkflow.mockRejectedValue(new Error("cart is locked"))
    eventBus.emit.mockRejectedValue(new Error("bus is down"))
    await expect(handlePayment(container, "pay", request(payFields()))).resolves.toEqual({ status: 500, code: 13 })
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("bus is down"))
  })

  it("answers 500 when the instances cannot be read", async () => {
    const { container, integration } = setup()
    integration.listUiDescriptors.mockImplementation(() => {
      throw new Error("integration module is down")
    })
    await expect(handlePayment(container, "pay", request(payFields()))).resolves.toEqual({ status: 500, code: 13 })
  })
})

describe("handleLogOnly", () => {
  it.each(["fail", "refund", "cancel"] as const)("answers 0 to %s and changes nothing", async (kind) => {
    const { container, query, paymentModule } = setup()
    const fields = payFields({ Status: kind === "fail" ? "Declined" : "Completed", ReasonCode: "5051", Reason: "InsufficientFunds" })
    await expect(handleLogOnly(container, kind, request(fields))).resolves.toEqual({ status: 200, code: 0 })
    expect(query.graph).not.toHaveBeenCalled()
    expect(paymentModule.getWebhookActionAndData).not.toHaveBeenCalled()
    expect(runWorkflow).not.toHaveBeenCalled()
  })

  it("logs a declined payment at info with its ReasonCode", async () => {
    const { container, logger } = setup()
    await handleLogOnly(container, "fail", request(payFields({ ReasonCode: "5051", Reason: "InsufficientFunds" })))
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("5051"))
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining(NOTIFIED_SESSION_ID))
  })

  it("answers 401 and 13 to a notification no instance signed", async () => {
    const { container } = setup()
    await expect(handleLogOnly(container, "refund", request(payFields(), "forged"))).resolves.toEqual({
      status: 401,
      code: 13,
    })
  })

  it("answers 500 when the instances cannot be read", async () => {
    const { container, integration } = setup()
    integration.getResolvedOptions.mockRejectedValue(new Error("integration module is down"))
    await expect(handleLogOnly(container, "cancel", request(payFields()))).resolves.toEqual({ status: 500, code: 13 })
  })
})

describe("notification logs", () => {
  it("never carry the API Secret, the card token, card data or the buyer's contacts", async () => {
    const { container, logger } = setup()
    runWorkflow.mockRejectedValueOnce(new Error("cart is locked"))
    await handleCheck(container, request(payFields()))
    await handleCheck(container, request(payFields(), "forged"))
    await handlePayment(container, "pay", request(payFields()))
    await handlePayment(container, "pay", request(payFields({ Amount: "1.00" })))
    await handleLogOnly(container, "fail", request(payFields({ ReasonCode: "5051" })))
    const text = logText(logger)
    expect(text).toContain(NOTIFIED_SESSION_ID)
    for (const secret of [SECRET_ONE, SECRET_TWO, "tk_secret_card_token", "424242", "12/30", "IVAN IVANOV", "buyer@example.com"]) {
      expect(text).not.toContain(secret)
    }
  })
})
