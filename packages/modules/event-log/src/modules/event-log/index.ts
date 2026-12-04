import { Module } from "@medusajs/framework/utils"
import { loadProviders } from "./loaders"
import EventLogModuleService from "./services/event-log-module"

/** Module key. Other packages find the journal by this string, never by importing the module. */
export const EVENT_LOG_MODULE = "gorgoEventLog"

export default Module(EVENT_LOG_MODULE, {
  service: EventLogModuleService,
  loaders: [loadProviders],
})

export type { EventLogModuleOptions, EventLogProviderEntry } from "./types"
