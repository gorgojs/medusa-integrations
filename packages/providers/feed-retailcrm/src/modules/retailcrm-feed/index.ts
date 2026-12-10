import RetailcrmFeedModuleService from "./service"
import { Module } from "@medusajs/framework/utils"

export const RETAILCRM_FEED_MODULE = "retailcrmFeed"

export default Module(RETAILCRM_FEED_MODULE, {
  service: RetailcrmFeedModuleService,
})
