import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"

/** Failures on demand, called by the /monitoring page. For this example only, not for a real store. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  switch (req.params.fault) {
    case "throw":
      throw Object.assign(new Error("demo: route failed"), { cause: new Error("demo: the cause") })
    case "medusa-error":
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "demo: invalid data")
    case "levels":
      logger.debug("demo: debug")
      logger.info("demo: info")
      logger.warn("demo: warn")
      logger.error("demo: error")
      console.log("demo: console.log")
      break
    case "subscriber":
      await req.scope.resolve(Modules.EVENT_BUS).emit({ name: "demo.failed", data: {} })
      break
    case "uncaught":
      setTimeout(() => {
        throw new Error("demo: uncaught exception")
      }, 10)
      break
    case "rejection":
      void Promise.reject(new Error("demo: unhandled rejection"))
      break
    case "exit":
      // How a start failure ends in Medusa: the error is logged, then process.exit in the same tick
      logger.error("demo: last words")
      process.exit(1)
    default:
      return res.sendStatus(404)
  }
  res.json({ ok: true })
}
