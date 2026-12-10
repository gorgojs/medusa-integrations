import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { Modules } from "@medusajs/framework/utils"
import { resolveIntegrationOptions } from "@gorgo/medusa-integration"
import { ProviderKeys } from "../types"
import type { StoredApishipOptions } from "../types/apiship"
import { assembleApishipOptions, assertApishipToken } from "../lib/apiship-options"
import { createApishipClient } from "../lib/client"
import { fetchShipmentDocuments, needsShipmentDocumentsSync } from "../lib/shipment-documents"
import { apishipErrorDetails, apishipLog, logApishipRequestFailed } from "../lib/journal"

const SYNC_LIMIT = 50

export const syncApishipShipmentDocumentsStep = createStep(
  "sync-apiship-shipment-documents-step",
  async (_: void, { container }) => {
    const fulfillmentModuleService = container.resolve(Modules.FULFILLMENT)
    const logger = container.resolve("logger")

    const fulfillments = await fulfillmentModuleService.listFulfillments(
      {
        provider_id: { $like: `${ProviderKeys.APISHIP}_%` } as any,
        canceled_at: { $eq: null } as any,
      },
      {
        relations: ["labels"],
        take: SYNC_LIMIT,
        order: { created_at: "DESC" },
      }
    )

    const pending = fulfillments.filter(needsShipmentDocumentsSync)

    let updated = 0
    let failed = 0
    for (const fulfillment of pending) {
      const instanceId = (fulfillment.data as any)?.instanceId ?? null
      const orderId = (fulfillment.data as any).orderId
      try {

        const stored = await resolveIntegrationOptions<StoredApishipOptions>({
          identifier: ProviderKeys.APISHIP,
          instance_id: instanceId,
        })
        const options = assembleApishipOptions(stored)
        assertApishipToken(options)
        const apishipClient = createApishipClient({
          token: options.token,
          isTest: options.is_test,
        })

        const labels = await fetchShipmentDocuments({
          apishipClient,
          orderId,
          logger,
          maxAttempts: 1,
        })

        if (Array.isArray(labels) && labels.length > 0) {
          await fulfillmentModuleService.updateFulfillment(fulfillment.id, {
            labels,
          })
          updated += 1
        }
      } catch (e: any) {
        // A carrier that has not issued the tracking number yet is the usual case and is retried
        // on the next run. An error ApiShip answered with is written to the journal as a warning,
        // since the next run retries it too.
        if (apishipErrorDetails(e).http_status) {
          failed += 1
          logApishipRequestFailed(
            apishipLog(container, instanceId),
            "syncShipmentDocuments",
            e,
            { vendor_order_id: orderId },
            "warn"
          )
        } else {
          logger.debug(
            `Apiship sync: fulfillment ${fulfillment.id} still not ready: ${e?.message ?? e}`
          )
        }
      }
    }

    // Written only when something changed: the job runs every five minutes.
    if (updated > 0 || failed > 0) {
      void apishipLog(container).event(
        "documents.synced",
        { checked: pending.length, updated, failed },
        { message: `Apiship sync: shipment documents updated for ${updated}/${pending.length} fulfillment(s), ${failed} failed` }
      )
    }

    return new StepResponse({ checked: pending.length, updated })
  }
)

export const syncApishipShipmentDocumentsWorkflow = createWorkflow(
  "sync-apiship-shipment-documents",
  () => {
    const result = syncApishipShipmentDocumentsStep()
    return new WorkflowResponse(result)
  }
)
