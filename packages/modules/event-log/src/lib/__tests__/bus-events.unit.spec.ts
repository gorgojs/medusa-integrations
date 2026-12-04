import { defineEvents } from "@gorgo/event-logger"
import {
  BUS_EVENTS_CATALOG,
  DEFAULT_BUS_EVENTS,
  busEventAttributes,
  busEventMessage,
  idKey,
  resolveBusEvents,
} from "../bus-events"

describe("resolveBusEvents", () => {
  it("uses the default list without the option and with true", () => {
    expect(resolveBusEvents(undefined)).toEqual([...DEFAULT_BUS_EVENTS])
    expect(resolveBusEvents(true)).toEqual([...DEFAULT_BUS_EVENTS])
  })

  it("turns the bridge off with false", () => {
    expect(resolveBusEvents(false)).toEqual([])
  })

  it("keeps own events and expands an area of core events", () => {
    const events = resolveBusEvents(["brand.synced", "order-edit.*"])
    expect(events).toEqual(["brand.synced", "order-edit.requested", "order-edit.confirmed", "order-edit.canceled"])
  })

  it("drops what is never written, the wildcard and unknown areas, and says so", () => {
    const warn = jest.fn()
    const events = resolveBusEvents(["*", "auth.password_reset", "user.*", "brand.*", "Not An Event", 5, "order.placed"], warn)
    expect(events).toEqual(["order.placed"])
    expect(warn).toHaveBeenCalledTimes(6)
  })

  it("falls back to the default list when the option is not a list", () => {
    const warn = jest.fn()
    expect(resolveBusEvents("order.placed", warn)).toEqual([...DEFAULT_BUS_EVENTS])
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

describe("busEventAttributes", () => {
  it("names the id by what it is", () => {
    expect(idKey("order.placed")).toBe("order_id")
    expect(idKey("payment.captured")).toBe("payment_id")
    expect(idKey("shipment.created")).toBe("fulfillment_id")
    expect(idKey("product-variant.updated")).toBe("product_variant_id")
    expect(idKey("brand.synced")).toBe("brand_id")
  })

  it("keeps the rest of the data and counts order edit actions", () => {
    expect(busEventAttributes("order.fulfillment_created", { order_id: "order_1", fulfillment_id: "ful_1", no_notification: false })).toEqual({
      order_id: "order_1",
      fulfillment_id: "ful_1",
      no_notification: false,
    })
    expect(busEventAttributes("order-edit.confirmed", { order_id: "order_1", actions: [{}, {}] })).toEqual({ order_id: "order_1", actions: 2 })
    expect(busEventAttributes("brand.synced", "x")).toEqual({ value: "x" })
  })
})

describe("the catalog", () => {
  it("is a valid catalog", () => {
    expect(() => defineEvents(BUS_EVENTS_CATALOG)).not.toThrow()
  })

  it("writes the English message from the same texts", () => {
    expect(busEventMessage("order.placed", { display_id: "1042" })).toBe("Order #1042 placed")
    expect(busEventMessage("brand.synced", {})).toBe("brand.synced")
  })
})
