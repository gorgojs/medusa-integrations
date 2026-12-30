import { MedusaService } from "@medusajs/framework/utils"
import { createTelemetryClient } from "@gorgo/telemetry"

import type { FeedDTO } from "../../types/feed"
import Feed from "./models/feed"
import { FEED_REGISTRATIONS_KEY, type FeedRegistration } from "./utils"

type InjectedDependencies = {
  [FEED_REGISTRATIONS_KEY]: Map<string, FeedRegistration>
}

class FeedModuleService extends MedusaService({ Feed }) {
  private static telemetry_ = createTelemetryClient({ packageDir: __dirname })

  protected readonly registrations_: Map<string, FeedRegistration>

  constructor(container: InjectedDependencies, ...rest: any[]) {
    super(container, ...rest)
    this.registrations_ = container[FEED_REGISTRATIONS_KEY]
    FeedModuleService.telemetry_.track("plugin.started")
  }

  /** The feed formats registered in `medusa-config`. */
  listFeedRegistrations(): FeedRegistration[] {
    return [...this.registrations_.values()]
  }

  getFeedRegistration(providerId: string): FeedRegistration | undefined {
    return this.registrations_.get(providerId)
  }

  /**
   * The registration that serves a feed. A feed made in the other mode has none:
   * settings are never taken from a place the config does not name.
   */
  findFeedRegistration(
    feed: Pick<FeedDTO, "provider_id" | "integration_id">
  ): FeedRegistration | undefined {
    const registration = this.registrations_.get(feed.provider_id)
    return registration?.integration_id === (feed.integration_id ?? null)
      ? registration
      : undefined
  }
}

export default FeedModuleService
