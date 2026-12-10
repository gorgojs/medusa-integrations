import FeedModuleService from "./service"
import { Module } from "@medusajs/framework/utils"
import { registerFeedYandexEvents } from "../../lib/journal-events"

// The feed's events and their texts, declared to the event log when the plugin loads.
registerFeedYandexEvents()

export const FEED_MODULE = "feed"

export default Module(FEED_MODULE, {
  service: FeedModuleService
})