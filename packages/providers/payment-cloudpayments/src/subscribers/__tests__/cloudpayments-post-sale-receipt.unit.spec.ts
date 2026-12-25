jest.mock("../../lib/post-sale-receipt", () => ({ sendPostSaleReceipts: jest.fn() }))

import { sendPostSaleReceipts } from "../../lib/post-sale-receipt"
import handler, { config } from "../cloudpayments-post-sale-receipt"

describe("cloudpayments-post-sale-receipt subscriber", () => {
  it("listens to shipments and deliveries", () => {
    expect(config.event).toEqual(["shipment.created", "delivery.created"])
  })

  it("hands the fulfillment id over", async () => {
    const container = {} as any
    await handler({ event: { name: "delivery.created", data: { id: "ful_01" } }, container } as any)
    expect(sendPostSaleReceipts).toHaveBeenCalledWith(container, "ful_01")
  })
})
