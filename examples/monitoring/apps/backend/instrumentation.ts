import { registerMonitoring } from "@gorgo/medusa-monitoring"

/** Medusa calls it once at start, before it takes requests. */
export function register() {
  registerMonitoring()
}
