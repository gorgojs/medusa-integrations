import {
  createStep,
  createWorkflow
} from "@medusajs/framework/workflows-sdk"
import { Modules } from "@medusajs/framework/utils"
import { APISHIP_CACHE_TTL } from "../lib/cache"

export type SaveCalculationStepInput = {
  key: string
  data: Record<string, unknown>
  ttl?: number
}

export const saveCalculationStep = createStep(
  "save-calculation-step",
  async ({ key, data, ttl = APISHIP_CACHE_TTL }: SaveCalculationStepInput, { container }) => {
    const cachingModuleService = container.resolve(Modules.CACHING)
    await cachingModuleService.set({ key, data, ttl })
  }
)

type SaveCalculationWorkflowInput = {
  key: string
  data: Record<string, unknown>
  ttl?: number
}

export const saveCalculationWorkflow = createWorkflow(
  "save-calculation",
  (input: SaveCalculationWorkflowInput) => {
    saveCalculationStep(input)
  }
)