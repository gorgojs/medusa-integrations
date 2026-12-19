import ar from "./json/ar.json" with { type: "json" }
import bg from "./json/bg.json" with { type: "json" }
import bs from "./json/bs.json" with { type: "json" }
import cs from "./json/cs.json" with { type: "json" }
import de from "./json/de.json" with { type: "json" }
import el from "./json/el.json" with { type: "json" }
import en from "./json/en.json" with { type: "json" }
import enGB from "./json/enGB.json" with { type: "json" }
import es from "./json/es.json" with { type: "json" }
import fa from "./json/fa.json" with { type: "json" }
import fi from "./json/fi.json" with { type: "json" }
import fr from "./json/fr.json" with { type: "json" }
import he from "./json/he.json" with { type: "json" }
import hr from "./json/hr.json" with { type: "json" }
import hu from "./json/hu.json" with { type: "json" }
import id from "./json/id.json" with { type: "json" }
import it from "./json/it.json" with { type: "json" }
import ja from "./json/ja.json" with { type: "json" }
import ko from "./json/ko.json" with { type: "json" }
import lt from "./json/lt.json" with { type: "json" }
import mk from "./json/mk.json" with { type: "json" }
import mn from "./json/mn.json" with { type: "json" }
import nl from "./json/nl.json" with { type: "json" }
import pl from "./json/pl.json" with { type: "json" }
import ptBR from "./json/ptBR.json" with { type: "json" }
import ptPT from "./json/ptPT.json" with { type: "json" }
import ro from "./json/ro.json" with { type: "json" }
import ru from "./json/ru.json" with { type: "json" }
import sv from "./json/sv.json" with { type: "json" }
import th from "./json/th.json" with { type: "json" }
import tr from "./json/tr.json" with { type: "json" }
import uk from "./json/uk.json" with { type: "json" }
import vi from "./json/vi.json" with { type: "json" }
import zhCN from "./json/zhCN.json" with { type: "json" }
import zhTW from "./json/zhTW.json" with { type: "json" }
// Texts of Medusa's events, next to their catalog, where the server reads them too.
import { BUS_EVENTS_TEXTS } from "../../lib/bus-events/i18n"

type Tree = { [key: string]: unknown }

/** Both trees of keys as one; on a clash the second one's leaf wins. */
function deepMerge(a: Tree, b: Tree): Tree {
  const out: Tree = { ...a }
  for (const [key, value] of Object.entries(b)) {
    const prev = out[key]
    out[key] =
      prev && value && typeof prev === "object" && typeof value === "object" && !Array.isArray(value)
        ? deepMerge(prev as Tree, value as Tree)
        : value
  }
  return out
}

/** The module's texts in every language Medusa Admin offers, by its language codes. */
const LOCALES = {
  ar, bg, bs, cs, de, el, en, enGB, es, fa, fi, fr, he, hr, hu, id, it, ja, ko, lt, mk, mn, nl, pl,
  ptBR, ptPT, ro, ru, sv, th, tr, uk, vi, zhCN, zhTW,
}

export default Object.fromEntries(
  Object.entries(LOCALES).map(([code, texts]) => [
    code,
    { translation: deepMerge(texts, BUS_EVENTS_TEXTS[code as keyof typeof LOCALES]) },
  ])
)
