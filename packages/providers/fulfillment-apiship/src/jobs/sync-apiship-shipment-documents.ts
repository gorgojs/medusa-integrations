import { MedusaContainer } from "@medusajs/framework/types"
import { syncApishipShipmentDocumentsWorkflow } from "../workflows/sync-apiship-shipment-documents"

export default async function job(container: MedusaContainer) {
  // The step writes `documents.synced` to the journal when anything changed.
  await syncApishipShipmentDocumentsWorkflow(container).run({
    input: {},
  })
}

export const config = {
  name: "sync-apiship-shipment-documents",
  schedule: "*/5 * * * *",
}
