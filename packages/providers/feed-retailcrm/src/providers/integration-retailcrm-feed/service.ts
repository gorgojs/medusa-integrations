import { toIntegrationDescriptor } from "@gorgo/medusa-feed"
import {
  AbstractIntegrationProviderService,
  defineIntegration,
  type IntegrationDescriptorInput,
} from "@gorgo/medusa-integration"

import { descriptor as feedDescriptor } from "../../descriptor"
import { RETAILCRM_FEED_IDENTIFIER } from "../../lib/identifier"

const descriptor = defineIntegration(toIntegrationDescriptor(feedDescriptor))

/** The feed's settings on the page of the Integration Module. */
export class RetailcrmFeedIntegrationProvider extends AbstractIntegrationProviderService {
  static identifier = RETAILCRM_FEED_IDENTIFIER

  get descriptor(): IntegrationDescriptorInput {
    return descriptor
  }
}
