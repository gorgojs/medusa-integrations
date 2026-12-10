import {
  AbstractFulfillmentProviderService,
  isDefined,
  MedusaError
} from "@medusajs/framework/utils"
import { createTelemetryClient } from "@gorgo/telemetry"
import {
  Logger,
  CalculateShippingOptionPriceDTO,
  CalculatedShippingOptionPrice,
  CreateShippingOptionDTO,
  CreateFulfillmentResult,
  FulfillmentDTO,
  FulfillmentItemDTO,
  FulfillmentOrderDTO,
} from "@medusajs/framework/types"
import {
  type TariffObject,
} from "../../../lib/apiship-client"
import {
  createApishipClient,
  type ApishipClient,
} from "../../../lib/client"
import {
  assertApishipToken,
  assembleApishipOptions,
} from "../../../lib/apiship-options"
import { fetchShipmentDocuments } from "../../../lib/shipment-documents"
import { ProviderKeys } from "../../../types"
import type {
  ApishipOptionsDTO,
  StoredApishipOptions,
} from "../../../types/apiship"
import {
  findTariff,
  getCheapestTariff,
  filterAllowedTariffs,
  pickStoredPoint,
  pickStoredTariff,
  mapToApishipOrderRequest,
  mapToApishipCalculatorRequest,
  hashObject
} from "../utils"
import {
  getShippingOptionWorkflow,
  getStockLocationWorkflow,
  getCalculationWorkflow,
  saveCalculationWorkflow
} from "../../../workflows"
import { resolveIntegrationOptions } from "@gorgo/medusa-integration"
import { apishipErrorDetails, apishipLog, logApishipRequestFailed, type ApishipLog } from "../../../lib/journal"
type InjectedDependencies = {
  logger: Logger
} & Record<string, any>
import axios, { AxiosError } from "axios"

class ApishipBase extends AbstractFulfillmentProviderService {
  protected logger_: Logger
  /** stdout and the integration's journal. Shipment steps go there as events, request bodies stay in stdout. */
  protected log_: ApishipLog
  protected instanceId_: string | null
  private static telemetry_ = createTelemetryClient({ packageDir: __dirname })

  /**
   * Validate options passed to the provider.
   */
  static validateOptions(): void {
    ApishipBase.telemetry_.track("plugin.started")
  }

  /**
   * Construct a new instance of the ApishipBase provider.
   */
  constructor(container: InjectedDependencies, options?: Record<string, unknown>) {
    super()
    this.logger_ = container.logger
    this.instanceId_ = (options?.id as string | undefined) ?? null
    this.log_ = apishipLog(container, this.instanceId_)
  }

  /**
   * Get Apiship client. Pass already-resolved options to avoid a second resolver round-trip.
   */
  private async getApishipClient_(
    apishipOptions?: ApishipOptionsDTO
  ): Promise<ApishipClient> {
    const { token, is_test } = apishipOptions ?? (await this.getApishipOptions_())
    return createApishipClient({ token, isTest: is_test })
  }

  /**
   * Every ApiShip call goes through here, so each one leaves the request it sent and the
   * payload it got back in the debug log under the same name. Only the body is logged — an
   * axios response carries the request object with it and does not survive JSON.stringify.
   */
  private async callApishipApi_<T>(
    name: string,
    request: unknown,
    apiCall: () => Promise<T>
  ): Promise<T> {
    this.log_.stdout.debug(
      `Apiship.${name} request: ${JSON.stringify(request, null, 2)}`
    )
    try {
      const response = await apiCall()
      this.log_.stdout.debug(
        `Apiship.${name} response: ${JSON.stringify((response as any)?.data ?? response, null, 2)}`
      )
      return response
    } catch (e: any) {
      this.log_.stdout.debug(
        `Apiship.${name} error: ${JSON.stringify(e?.response?.data ?? e?.message ?? e, null, 2)}`
      )
      throw e
    }
  }

  /**
   * The sender fields are optional in the descriptor (a price quote doesn't need them), but
   * ApiShip rejects an order without them — so this is where they're enforced.
   */
  private assertOrderOptions_(apishipOptions: ApishipOptionsDTO) {
    const required = [
      "sender_country_code",
      "sender_address_string",
      "sender_contact_name",
      "sender_phone",
    ] as const

    for (const field of required) {
      if (!apishipOptions[field]?.trim()) {
        throw new Error(`Apiship ${field} is required`)
      }
    }
  }

  /** 
   * Get Apiship integration options from the Medusa integration provider.
   */
  private async getApishipOptions_(): Promise<ApishipOptionsDTO> {
    const apishipOptions = await resolveIntegrationOptions<StoredApishipOptions>({
      identifier: ProviderKeys.APISHIP,
      instance_id: this.instanceId_,
    })
    // The resolver already guarantees the integration is enabled, complete and defaulted;
    // assembling lifts the connection list out of the opaque `settings` blob.
    const assembled = assembleApishipOptions(apishipOptions)
    assertApishipToken(assembled)
    return assembled
  }

  /**
   * Calculate price.
   */
  async calculatePrice(
    optionData: CalculateShippingOptionPriceDTO["optionData"],
    data: CalculateShippingOptionPriceDTO["data"],
    context: CalculateShippingOptionPriceDTO["context"]
  ): Promise<CalculatedShippingOptionPrice> {
    this.log_.stdout.debug(`Apiship.calculatePrice input: ${JSON.stringify({ optionData, data, context }, null, 2)}`)
    const deliveryType = optionData.deliveryType as number
    const allowedTariffs = await this.getAllowedTariffs_(optionData, context)
    const chosenTariff = findTariff(
      allowedTariffs,
      deliveryType,
      (data as any)?.apishipData?.tariff,
      (data as any)?.apishipData?.point?.id
    )

    const price = typeof chosenTariff?.deliveryCost === "number"
      ? chosenTariff.deliveryCost
      : getCheapestTariff(allowedTariffs, deliveryType).deliveryCost as number

    if (typeof price !== "number") {
      void this.log_.event(
        "rates.unavailable",
        {
          shipping_option_id: optionData.id as string,
          cart_id: context.id as string,
          delivery_type: String(deliveryType),
          tariffs: countTariffs(allowedTariffs, deliveryType),
        },
        { level: "warn", message: `Apiship.calculatePrice: no available tariff for cart ${context.id} (deliveryType ${deliveryType})` }
      )
    }

    const result = {
      calculated_amount: price,
      is_calculated_price_tax_inclusive: true,
      data: allowedTariffs,
    }

    this.log_.stdout.debug(`Apiship.calculatePrice output: ${JSON.stringify(result, null, 2)}`)
    return result
  }

  private async getAllowedTariffs_(
    optionData: CalculateShippingOptionPriceDTO["optionData"],
    context: CalculateShippingOptionPriceDTO["context"]
  ) {
    const apishipOptions = await this.getApishipOptions_()
    const apishipClient = await this.getApishipClient_(apishipOptions)
    const calculatorRequest = mapToApishipCalculatorRequest(
      optionData,
      context,
      apishipOptions
    )

    const shippingOptionId = optionData.id as string
    const cartId = context.id as string
    const hash = hashObject({
      cartId,
      ...calculatorRequest
    })
    const key = `apiship:calc:${this.instanceId_ ?? "default"}:${hash}:${shippingOptionId}`

    const { result: cache } = await getCalculationWorkflow().run({
      input: { key },
    })

    let tariffs: any
    const cached = Boolean(cache)
    if (cache) {
      this.log_.stdout.debug(`There is a record with a key: ${key} in cache`)
      tariffs = cache
    } else {
      try {
        const { data: response } = await this.callApishipApi_(
          "calculatorApi.getCalculator",
          { calculatorRequest },
          () => apishipClient.calculatorApi.getCalculator({ calculatorRequest })
        )
        tariffs = response

        await saveCalculationWorkflow().run({
          input: { key, data: tariffs },
        })
      } catch (error) {
        throw this.fail("calculatePrice", "An error occurred in calculatePrice", error)
      }
    }

    const allowed = filterAllowedTariffs(
      tariffs,
      apishipOptions.connections,
      context.from_location?.id
    )
    const deliveryType = optionData.deliveryType as number
    const total = countTariffs(tariffs, deliveryType)
    const available = countTariffs(allowed, deliveryType)
    void this.log_.event(
      "rates.calculated",
      {
        shipping_option_id: shippingOptionId,
        cart_id: cartId,
        delivery_type: String(deliveryType),
        tariffs: total,
        allowed: available,
        cached,
      },
      { level: "debug", message: `Apiship.calculatePrice: ${available} of ${total} tariffs available for cart ${cartId}${cached ? " (cached)" : ""}` }
    )
    return allowed
  }

  async canCalculate(data: CreateShippingOptionDTO): Promise<boolean> {
    return true
  }

  /**
   * Create a new order.
   */
  async createFulfillment(
    data: Record<string, unknown>,
    items: Partial<Omit<FulfillmentItemDTO, "fulfillment">>[],
    order: Partial<FulfillmentOrderDTO> | undefined,
    fulfillment: Partial<Omit<FulfillmentDTO, "provider_id" | "data" | "items">>
  ): Promise<CreateFulfillmentResult> {
    this.log_.stdout.debug(`Apiship.createFulfillment input: ${JSON.stringify({ data, items, order, fulfillment }, null, 2)}`)
    const apishipOptions = await this.getApishipOptions_()
    const apishipClient = await this.getApishipClient_(apishipOptions)
    this.assertOrderOptions_(apishipOptions)

    const locationId = fulfillment.location_id as string
    const { result: stockLocation } = await getStockLocationWorkflow()
      .run({
        input: {
          id: locationId
        }
      })
    const { result: shippingOption } = await getShippingOptionWorkflow()
      .run({
        input: {
          id: fulfillment.shipping_option_id!
        }
      })
    const deliveryType = shippingOption.data?.deliveryType as number
    const pickupType = shippingOption.data?.pickupType as number
    const apishipData = data.apishipData as any
    const tariffId = apishipData?.tariff.tariffId
    const providerKey = apishipData?.tariff.providerKey
    const pointOutId = apishipData?.point?.id
      ? Number(apishipData.point.id)
      : undefined
    const apishipOrder = mapToApishipOrderRequest(
      apishipOptions,
      order!,
      stockLocation,
      providerKey,
      tariffId,
      deliveryType,
      pickupType,
      pointOutId
    )

    const idempotencyKey = `apiship:fulfillment:${this.instanceId_ ?? "default"}:${hashObject({
      orderId: order?.id,
      itemIds: (items ?? []).map((item) => item.line_item_id).filter(Boolean).sort(),
      providerKey,
      tariffId,
      deliveryType,
      pickupType,
      pointOutId,
    })}`
    const { result: cachedOrder } = await getCalculationWorkflow().run({
      input: { key: idempotencyKey },
    })

    let orderId: number | undefined
    const reused = Boolean(cachedOrder)
    try {
      if (cachedOrder) {
        this.log_.stdout.debug(`There is a record with a key: ${idempotencyKey} in cache`)
        orderId = (cachedOrder as any).orderId
      } else {
        const response = await this.callApishipApi_(
          "ordersApi.addOrder",
          { orderRequest: apishipOrder },
          () => apishipClient.ordersApi.addOrder({ orderRequest: apishipOrder })
        )
        orderId = response.data.orderId
        await saveCalculationWorkflow().run({
          input: {
            key: idempotencyKey,
            data: { orderId, order: apishipOrder },
            ttl: 60 * 60 * 24,
          },
        })
      }
    } catch (e: any) {
      throw this.fail("createFulfillment", "An error occurred in createFulfillment", e, { order_id: order?.id })
    }

    let labels: any[] = []
    try {
      // Only the tracking number is waited for here. The label PDF isn't ready this soon after
      // the order is created, and polling for it holds the fulfillment up — the scheduled sync
      // job fills it in once the carrier produces it.
      labels = await this.getShipmentDocuments({ orderId, waitForLabel: false, journal: false })
    } catch (e: any) {
      // The order exists in ApiShip and the sync job retries, so this is a warning, not a failure.
      void this.log_.event(
        "shipment.documents_pending",
        { vendor_order_id: String(orderId), order_id: order?.id, error: apishipErrorDetails(e).error },
        {
          level: "warn",
          message: `Apiship.createFulfillment: order ${orderId} was created, but fetching shipment documents failed: ${e?.message ?? e}`,
        }
      )
    }

    void this.log_.event(
      "shipment.created",
      {
        vendor_order_id: String(orderId),
        order_id: order?.id,
        fulfillment_id: (fulfillment as any)?.id,
        provider_key: providerKey,
        tariff_id: tariffId !== undefined ? String(tariffId) : undefined,
        delivery_type: deliveryType !== undefined ? String(deliveryType) : undefined,
        point_id: pointOutId !== undefined ? String(pointOutId) : undefined,
        tracking_number: labels[0]?.tracking_number || undefined,
        reused,
      },
      { message: `Apiship.createFulfillment: order ${orderId} ${reused ? "reused" : "created"} for Medusa order ${order?.id} with ${providerKey}` }
    )

    const result: CreateFulfillmentResult = {
      data: {
        orderId,
        order: apishipOrder,
        instanceId: this.instanceId_,
      },
      labels,
    }
    this.log_.stdout.debug(
      `Apiship.createFulfillment output: ${JSON.stringify(result, null, 2)}`
    )
    return result
  }

  /**
   * Pick tariff id.
   */
  async pickTariffId(providerKey: string): Promise<number> {
    this.log_.stdout.debug(`Apiship.pickTariffId input: ${JSON.stringify(providerKey)}`)
    const fields = "id,tariffId,providerKey,name"
    const filter = `providerKey=${providerKey}`
    let rows: TariffObject[] | undefined
    try {
      const apishipClient = await this.getApishipClient_()
      const tariffsRequest = {
        limit: 100,
        offset: 0,
        filter,
        fields
      }
      const { data: response } = await this.callApishipApi_(
        "listsApi.getListTariffs",
        tariffsRequest,
        () => apishipClient.listsApi.getListTariffs(tariffsRequest)
      )
      const r = response.rows || []
      if (r.length) {
        rows = r as TariffObject[]
      }
    } catch (e: any) {
      this.log_.stdout.debug(`Apiship.getListTariffs failed with "${filter}": ${e?.message ?? e}`)
    }
    if (!rows?.length) {
      throw new Error(`No current tariffs found for ProviderKey=${providerKey}`)
    }
    const tarrif = rows[0]
    const id = tarrif.id
    if (!id) {
      throw new Error(`Failed to retrieve tariffId from the first tariff (providerKey=${providerKey})`)
    }
    this.log_.stdout.debug(`Apiship.pickTariffId output: ${id} (${tarrif.name})`)
    return Number(id)
  }

  /**
   * Cancel an existing order.
   */
  async cancelFulfillment(data: Record<string, unknown>): Promise<any> {
    this.log_.stdout.debug(`Apiship.cancelFulfillment input: ${JSON.stringify(data, null, 2)}`)
    const orderId = data?.orderId as number
    try {
      const apishipClient = await this.getApishipClient_()
      const response = await this.callApishipApi_(
        "ordersApi.cancelOrder",
        { orderId },
        () => apishipClient.ordersApi.cancelOrder({ orderId })
      )
      void this.log_.event(
        "shipment.canceled",
        { vendor_order_id: String(orderId) },
        { message: `Apiship.cancelFulfillment: order ${orderId} canceled` }
      )
      return response
    } catch (e: any) {
      throw this.fail("cancelFulfillment", "An error occurred in cancelFulfillment", e, { vendor_order_id: orderId })
    }
  }

  private sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms))
  }

  /**
   * Retrieve a trcking information for orders.
   */
  async getShipmentDocuments(data: Record<string, unknown>): Promise<never[]> {
    this.log_.stdout.debug(`Apiship.getShipmentDocuments input: ${JSON.stringify(data, null, 2)}`)

    const orderId = data?.orderId as number
    const waitForLabel = data?.waitForLabel !== false
    // `createFulfillment` writes the outcome as part of its own events.
    const journal = data?.journal !== false
    try {
      const apishipClient = await this.getApishipClient_()
      const labels = await fetchShipmentDocuments({
        apishipClient,
        orderId,
        waitForLabel,
        logger: this.log_.stdout,
        sleep: (ms) => this.sleep(ms),
      })
      this.log_.stdout.debug(`Apiship.getShipmentDocuments output: ${JSON.stringify(labels, null, 2)}`)
      if (journal) {
        void this.log_.event(
          "documents.retrieved",
          {
            vendor_order_id: String(orderId),
            kind: "label",
            tracking_number: labels[0]?.tracking_number || undefined,
            has_label: Boolean(labels[0]?.label_url),
          },
          { message: `Apiship.getShipmentDocuments: documents for order ${orderId} received` }
        )
      }
      return labels as unknown as never[]
    } catch (e: any) {
      if (journal) {
        logApishipRequestFailed(this.log_, "getShipmentDocuments", e, { vendor_order_id: orderId })
      } else {
        this.log_.stdout.debug(`Apiship.getShipmentDocuments error: ${e?.message ?? e}`)
      }
      throw Object.assign(new Error(`Apiship.getShipmentDocuments failed: ${e?.message ?? e}`), { cause: e })
    }
  }

  /**
   * Create a return order.
   */
  async createReturnFulfillment(fulfillment: Record<string, unknown>): Promise<CreateFulfillmentResult> {
    this.log_.stdout.debug(`Apiship.createReturnFulfillment input: ${JSON.stringify(fulfillment, null, 2)}`)

    return { data: {}, labels: [] } as CreateFulfillmentResult
  }

  /**
   * Retrieve waybills for orders.
   */
  async getFulfillmentDocuments(data: any): Promise<never[]> {
    this.log_.stdout.debug(`Apiship.getFulfillmentDocuments input: ${JSON.stringify(data, null, 2)}`)

    const orderId = data.orderId as number
    const documentsRequest = {
      orderIds: [orderId],
      format: "pdf"
    }
    try {
      const apishipClient = await this.getApishipClient_()
      const { data: response } = await this.callApishipApi_(
        "orderDocsApi.getWaybills",
        { documentsRequest },
        () => apishipClient.orderDocsApi.getWaybills({ documentsRequest })
      )
      const result = response?.waybillItems?.[0].file
      this.log_.stdout.debug(`Apiship.getFulfillmentDocuments output: ${JSON.stringify(result, null, 2)}`)
      void this.log_.event(
        "documents.retrieved",
        { vendor_order_id: String(orderId), kind: "waybill" },
        { message: `Apiship.getFulfillmentDocuments: waybill for order ${orderId} received` }
      )
      return result as unknown as never[]
    } catch (e: any) {
      throw this.fail("getFulfillmentDocuments", "An error occurred in getFulfillmentDocuments", e, { vendor_order_id: orderId })
    }
  }

  /**
   * Get return documents.
   */
  async getReturnDocuments(data: any): Promise<never[]> {
    this.log_.stdout.debug(`Apiship.getReturnDocuments input: ${JSON.stringify(data, null, 2)}`)

    return [] as never[]
  }

  /**
   * Retrieve documents.
   */
  async retrieveDocuments(
    fulfillmentData: any,
    documentType: any
  ): Promise<void> {
    this.log_.stdout.debug(`Apiship.retrieveDocuments input: ${JSON.stringify({ fulfillmentData, documentType }, null, 2)}`)

    return
  }

  /**
   * Validate fulfillment data.
   */
  async validateFulfillmentData(
    optionData: any,
    data: any,
    context: any
  ): Promise<any> {
    this.log_.stdout.debug(`Apiship.validateFulfillmentData input: ${JSON.stringify({ optionData, data, context }, null, 2)}`)
    const selection = data?.apishipData
    if (!selection) {
      return data
    }

    const deliveryType = optionData.deliveryType as number
    const allowedTariffs = await this.getAllowedTariffs_(optionData, context)
    const tariff = findTariff(allowedTariffs, deliveryType, selection.tariff, selection.point?.id)

    if (!tariff) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The chosen ApiShip tariff is not available for this cart"
      )
    }

    const pointId = selection.point?.id
    const servesPoint = (tariff.pointIds ?? []).some(
      (id) => String(id) === String(pointId)
    )

    if (deliveryType === 2 && !servesPoint) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The chosen pickup point is not served by the chosen ApiShip tariff"
      )
    }

    return {
      ...data,
      apishipData: {
        deliveryType,
        tariff: pickStoredTariff(tariff, selection.tariff?.key),
        ...(deliveryType === 2
          ? { point: pickStoredPoint(selection.point, tariff.providerKey) }
          : {}),
      },
    }
  }

  async validateOption(data: any): Promise<boolean> {
    this.log_.stdout.debug(`Apiship.validateOption input: ${JSON.stringify(data, null, 2)}`)

    if (!isDefined(data.id)) {
      this.log_.stdout.error("Required option `id` is missing in shipping option data")
      return false
    }
    if (!isDefined(data.deliveryType)) {
      this.log_.stdout.error("Required option `deliveryType` is missing in shipping option data")
      return false
    } else if (![1, 2].includes(data.deliveryType)) {
      this.log_.stdout.error(`Invalid option \`deliveryType\` provided in shipping option data. Valid values are: ${[1, 2].join(", ")}`)
      return false
    }
    if (!isDefined(data.pickupType)) {
      this.log_.stdout.error("Required option `pickupType` is missing in shipping option data")
      return false
    } else if (![1, 2].includes(data.pickupType)) {
      this.log_.stdout.error(`Invalid option \`pickupType\` provided in shipping option data. Valid values are: ${[1, 2].join(", ")}`)
      return false
    }
    return true
  }

  /**
   * The error to throw for a failed ApiShip call, written to the journal on the way with
   * ApiShip's HTTP status and error code: Medusa reports it to whoever called, but only the
   * journal keeps it where the merchant looks for it later.
   */
  protected fail(
    operation: string,
    message: string,
    error: unknown,
    ids: { vendor_order_id?: string | number; order_id?: string } = {}
  ): Error {
    logApishipRequestFailed(this.log_, operation, error, ids)
    return this.buildError(message, error as Error)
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

/** Tariffs of a calculator response for one delivery type (1 to the door, 2 to a point). */
function countTariffs(response: any, deliveryType: number): number {
  const groups = response?.[deliveryType === 1 ? "deliveryToDoor" : "deliveryToPoint"]
  if (!Array.isArray(groups)) return 0
  return groups.reduce((sum: number, group: any) => sum + (group?.tariffs?.length ?? 0), 0)
}

export default ApishipBase
