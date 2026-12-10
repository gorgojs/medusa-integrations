jest.mock("@gorgo/telemetry", () => ({
  createTelemetryClient: () => ({ track: () => {} }),
}))

jest.mock("../../../../workflows", () => ({
  getCalculationWorkflow: jest.fn(),
  saveCalculationWorkflow: jest.fn(),
  getStockLocationWorkflow: jest.fn(),
  getShippingOptionWorkflow: jest.fn(),
}))

import axios from "axios"
import {
  getStockLocationWorkflow,
  getShippingOptionWorkflow,
  getCalculationWorkflow,
  saveCalculationWorkflow,
} from "../../../../workflows"
import ApishipService from "../../services/apiship"
import { apishipEvents, apishipTranslations } from "../../journal-events"
import { baseStockLocation, makeApishipClient, makeApishipOptions, makeLogger, makeOrder } from "./test-utils"

/** The provider as Medusa builds it: a cradle with the logger and, here, the journal in it. */
function makeJournaledProvider(client = makeApishipClient(), instanceId?: string) {
  const emit = jest.fn((_event: any) => "id")
  const registerCatalog = jest.fn()
  const cradle = { logger: makeLogger(), gorgoEventLog: { emit, registerCatalog } }
  const provider = new (ApishipService as any)(cradle, instanceId ? { id: instanceId } : {})
  provider.getApishipOptions_ = async () => makeApishipOptions()
  provider.getApishipClient_ = async () => client
  const events = () => emit.mock.calls.map(([e]) => e)
  return { provider, events, registerCatalog }
}

function mockWorkflows() {
  ;(getStockLocationWorkflow as unknown as jest.Mock).mockReturnValue({
    run: jest.fn().mockResolvedValue({ result: baseStockLocation }),
  })
  ;(getShippingOptionWorkflow as unknown as jest.Mock).mockReturnValue({
    run: jest.fn().mockResolvedValue({ result: { id: "so-01", data: { deliveryType: 1, pickupType: 1 } } }),
  })
  ;(getCalculationWorkflow as unknown as jest.Mock).mockReturnValue({
    run: jest.fn().mockResolvedValue({ result: null }),
  })
  ;(saveCalculationWorkflow as unknown as jest.Mock).mockReturnValue({
    run: jest.fn().mockResolvedValue({ result: undefined }),
  })
}

function apiError(status: number, code: string, description: string) {
  const error = new axios.AxiosError("Request failed")
  ;(error as any).response = { status, data: { code, description } }
  return error
}

describe("ApiShip in the integration's journal", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockWorkflows()
  })

  it("hands the journal its catalog and writes a created shipment under the integration's source and instance", async () => {
    const client = makeApishipClient()
    client.ordersApi.addOrder.mockResolvedValue({ data: { orderId: 9999 } })
    client.ordersApi.getOrderInfo.mockResolvedValue({ data: { order: { providerNumber: "CDEK-123" } } })
    const { provider, events, registerCatalog } = makeJournaledProvider(client, "main")

    await provider.createFulfillment(
      { apishipData: { tariff: { tariffId: 123, providerKey: "cdek" } } },
      [],
      makeOrder(),
      { id: "ful-01", location_id: "loc-01", shipping_option_id: "so-01" }
    )

    expect(registerCatalog).toHaveBeenCalledWith("integration:apiship", apishipEvents, {
      translations: apishipTranslations,
      package: { name: "@gorgo/medusa-fulfillment-apiship", version: expect.any(String) },
    })
    expect(events()).toEqual([
      expect.objectContaining({
        name: "shipment.created",
        source: "integration:apiship",
        instanceId: "main",
        attributes: expect.objectContaining({
          vendor_order_id: "9999",
          order_id: "order-01",
          provider_key: "cdek",
          tracking_number: "CDEK-123",
          reused: false,
        }),
      }),
    ])
  })

  it("writes an ApiShip error with its HTTP status and code, without the token", async () => {
    const client = makeApishipClient()
    client.ordersApi.cancelOrder.mockRejectedValue(apiError(404, "ORDER_NOT_FOUND", "Order not found"))
    const { provider, events } = makeJournaledProvider(client)

    await expect(provider.cancelFulfillment({ orderId: 9999 })).rejects.toThrow(/404/)

    expect(events()).toEqual([
      expect.objectContaining({
        name: "request.failed",
        level: "error",
        attributes: expect.objectContaining({
          operation: "cancelFulfillment",
          vendor_order_id: "9999",
          http_status: "404",
          error_code: "ORDER_NOT_FOUND",
          error: "Order not found",
        }),
      }),
    ])
    expect(JSON.stringify(events())).not.toContain("test-apiship-token")
  })

  it("writes a cancel", async () => {
    const client = makeApishipClient()
    client.ordersApi.cancelOrder.mockResolvedValue({ data: { success: true } })
    const { provider, events } = makeJournaledProvider(client)

    await provider.cancelFulfillment({ orderId: 9999 })

    expect(events().map((e) => [e.name, e.attributes.vendor_order_id])).toEqual([["shipment.canceled", "9999"]])
  })

  it("warns when ApiShip has no tariff for the cart", async () => {
    const client = makeApishipClient()
    client.calculatorApi.getCalculator.mockResolvedValue({ data: { deliveryToDoor: [], deliveryToPoint: [] } })
    const { provider, events } = makeJournaledProvider(client)

    await provider.calculatePrice(
      { id: "so-01", deliveryType: 1, pickupType: 1 },
      {},
      { id: "cart-01", items: [], shipping_address: { country_code: "ru" }, from_location: { id: "loc-01", address: baseStockLocation.address } }
    )

    expect(events().map((e) => [e.name, e.level])).toEqual([
      ["rates.calculated", "debug"],
      ["rates.unavailable", "warn"],
    ])
  })

  it("has every catalog text in both languages", () => {
    const keys = (o: any, p = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]))
    expect(keys(apishipTranslations.ru).sort()).toEqual(keys(apishipTranslations.en).sort())
  })
})
