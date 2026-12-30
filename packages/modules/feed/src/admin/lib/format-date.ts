/** Medusa names languages `ptBR` and `zhCN`, which Intl rejects. */
const intlLocale = (language: string): string => {
  try {
    return Intl.getCanonicalLocales(language.replace(/^([a-z]{2})([A-Z]{2})$/, "$1-$2"))[0] ?? "en"
  } catch {
    return "en"
  }
}

const WEEK_SECONDS = 7 * 86400

/** How the Admin shows a moment in its language. */
export const dateFormat = (language: string, now: number = Date.now()) => {
  const locale = intlLocale(language)
  const since = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" })
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" })
  const full = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "medium" })
  return {
    /** "5 min. ago" within a week, the date after that. */
    relative: (iso: string): string => {
      const seconds = Math.max(0, Math.floor((now - Date.parse(iso)) / 1000))
      if (seconds < 60) return since.format(0, "second")
      if (seconds < 3600) return since.format(-Math.floor(seconds / 60), "minute")
      if (seconds < 86400) return since.format(-Math.floor(seconds / 3600), "hour")
      if (seconds < WEEK_SECONDS) return since.format(-Math.floor(seconds / 86400), "day")
      return date.format(new Date(iso))
    },
    /** "December 30, 2026 at 12:14:03", for a tooltip. */
    full: (iso: string): string => full.format(new Date(iso)),
  }
}
