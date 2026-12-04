import { afterEach, describe, expect, it, jest } from "@jest/globals"
import { asFunction, createContainer } from "@medusajs/framework/awilix"
import { takePendingEventSources } from "@gorgo/event-logger"
import { registerEventSources } from "../load-providers"

const REGISTRY = Symbol.for("gorgo.event-log")
const events = { "exchange.finished": {} }
const translations = { en: { onec: {} }, ru: { onec: {} } }

const provider = (identifier: string, descriptor: Record<string, unknown>) => ({
  getIdentifier: () => identifier,
  descriptor,
})

function container(providers: Record<string, () => unknown>) {
  const c = createContainer()
  for (const [key, make] of Object.entries(providers)) c.register({ [key]: asFunction(make).singleton() })
  return c
}

afterEach(() => {
  takePendingEventSources()
  delete (globalThis as Record<symbol, unknown>)[REGISTRY]
})

describe("registerEventSources", () => {
  it("declares each provider once, with its translations and package, before the journal starts", () => {
    registerEventSources(
      container({
        int_1c: () => provider("1c", { events, translations }),
        int_1c_second: () => provider("1c", { events, translations }),
        int_plain: () => provider("plain", {}),
      }),
      { "1c": { name: "@gorgo-store/medusa-erp-1c", version: "2.0.0", author: null, authorUrl: null } as any }
    )
    expect(takePendingEventSources()).toEqual([
      {
        source: "integration:1c",
        catalog: events,
        meta: { translations, package: { name: "@gorgo-store/medusa-erp-1c", version: "2.0.0" } },
      },
    ])
  })

  it("goes straight to a running journal and skips a provider that fails to build", () => {
    const registerCatalog = jest.fn()
    ;(globalThis as Record<symbol, unknown>)[REGISTRY] = { version: 1, emit: () => "id", registerCatalog }
    registerEventSources(
      container({
        int_broken: () => {
          throw new Error("no options")
        },
        "int_yookassa-pro": () => provider("yookassa-pro", { events }),
      }),
      {}
    )
    expect(registerCatalog).toHaveBeenCalledTimes(1)
    expect(registerCatalog).toHaveBeenCalledWith("integration:yookassa-pro", events, undefined)
  })
})
