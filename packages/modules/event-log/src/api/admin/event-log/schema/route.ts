import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { AdminLogSchemaResponse } from "../../../../types/http"
import { readSchema } from "../_helpers"

/**
 * The event catalogs of every source and the facets merged over them, so Admin can name events,
 * translate messages, render attributes and offer filters. From memory; no storage request.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse<AdminLogSchemaResponse>) => {
  res.json(await readSchema(req))
}
