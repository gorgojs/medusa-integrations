import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { linkedFeedProblem } from "../../../../lib/linked"
import { resolveFeedService } from "../../../../utils/feed-service"

/** The feed formats from the config, with what the Admin needs to draw their settings. */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const providers = resolveFeedService(req.scope)
    .listFeedRegistrations()
    .map((registration) => ({
      provider_id: registration.provider_id,
      identifier: registration.identifier,
      instance_id: registration.instance_id,
      integration_id: registration.integration_id,
      descriptor: registration.provider.descriptor,
      error: linkedFeedProblem(req.scope, registration),
    }))

  res.status(200).json({ providers })
}
