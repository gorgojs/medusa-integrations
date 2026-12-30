import { addToCartWorkflow } from "@medusajs/medusa/core-flows"

/** Breaks adding one variant to the cart, set in DEMO_BROKEN_VARIANT_ID. */
addToCartWorkflow.hooks.validate(({ input }) => {
  const broken = process.env.DEMO_BROKEN_VARIANT_ID
  if (broken && input.items.some((item) => item.variant_id === broken)) {
    throw new Error("demo: adding to cart failed")
  }
})
