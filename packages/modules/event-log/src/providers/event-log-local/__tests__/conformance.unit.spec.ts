import { runEventLogProviderConformance } from "../../../testing"
import { LocalEventLogProvider } from "../service"

runEventLogProviderConformance("event-log-local", () => new LocalEventLogProvider({}, {}))
