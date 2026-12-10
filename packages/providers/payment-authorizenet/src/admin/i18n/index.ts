import en from "./json/en.json" with { type: "json" }
import ru from "./json/ru.json" with { type: "json" }
// The event log's texts live next to its catalog, where the server reads them too.
import eventLogEn from "../../providers/payment-authorizenet/event-log-i18n/en.json" with { type: "json" }
import eventLogRu from "../../providers/payment-authorizenet/event-log-i18n/ru.json" with { type: "json" }

export default {
  // The plugin's own texts are in its `gorgo` namespace; the journal reads its events' texts from
  // the default one.
  en: { gorgo: en, translation: eventLogEn },
  ru: { gorgo: ru, translation: eventLogRu },
}
