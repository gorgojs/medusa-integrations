import { defineMiddlewares } from "@medusajs/framework/http"

export default defineMiddlewares({
  routes: [
    {
      // The signature is an HMAC of the body exactly as it arrived (D, "Проверка уведомлений").
      matcher: "/hooks/cloudpayments/*",
      method: ["POST"],
      bodyParser: { preserveRawBody: true },
    },
  ],
})
