import { Module } from "@medusajs/framework/utils"

import loadProviders from "./loaders/load-providers"
import FeedModuleService from "./service"

export const FEED_MODULE = "feed"

export default Module(FEED_MODULE, {
  service: FeedModuleService,
  loaders: [loadProviders],
})
