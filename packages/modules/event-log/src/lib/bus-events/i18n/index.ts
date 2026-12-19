import type { EventTranslations } from "@gorgo/event-logger"
import ar from "./ar.json"
import bg from "./bg.json"
import bs from "./bs.json"
import cs from "./cs.json"
import de from "./de.json"
import el from "./el.json"
import en from "./en.json"
import enGB from "./enGB.json"
import es from "./es.json"
import fa from "./fa.json"
import fi from "./fi.json"
import fr from "./fr.json"
import he from "./he.json"
import hr from "./hr.json"
import hu from "./hu.json"
import id from "./id.json"
import it from "./it.json"
import ja from "./ja.json"
import ko from "./ko.json"
import lt from "./lt.json"
import mk from "./mk.json"
import mn from "./mn.json"
import nl from "./nl.json"
import pl from "./pl.json"
import ptBR from "./ptBR.json"
import ptPT from "./ptPT.json"
import ro from "./ro.json"
import ru from "./ru.json"
import sv from "./sv.json"
import th from "./th.json"
import tr from "./tr.json"
import uk from "./uk.json"
import vi from "./vi.json"
import zhCN from "./zhCN.json"
import zhTW from "./zhTW.json"

/**
 * Texts of the catalog of the source `medusa`, by the language codes of Medusa Admin: the module
 * stores them with the catalog, and Admin merges them into its own texts.
 */
export const BUS_EVENTS_TEXTS = {
  ar, bg, bs, cs, de, el, en, enGB, es, fa, fi, fr, he, hr, hu, id, it, ja,
  ko, lt, mk, mn, nl, pl, ptBR, ptPT, ro, ru, sv, th, tr, uk, vi, zhCN, zhTW,
} satisfies EventTranslations
