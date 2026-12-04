import { describe, it } from "@jest/globals"
import { runEventLogProviderConformance } from "../../../testing"
import { VictoriaLogsProvider } from "../service"

/**
 * Against a real VictoriaLogs, when one is running:
 *   docker run -d --name vlogs -p 9428:9428 victoriametrics/victoria-logs
 *   VICTORIALOGS_URL=http://localhost:9428 yarn test:unit
 */
const url = process.env.VICTORIALOGS_URL

if (url) {
  runEventLogProviderConformance("event-log-victorialogs", () => new VictoriaLogsProvider({}, { url }), {
    // VictoriaLogs makes a batch searchable after about a second.
    settle: () => new Promise((resolve) => setTimeout(resolve, 2000)),
  })
} else {
  describe("event-log-victorialogs: event log provider conformance", () => {
    it.skip("needs VICTORIALOGS_URL", () => undefined)
  })
}
