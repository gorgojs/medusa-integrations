import { dateFormat } from "../format-date"

const NOW = Date.UTC(2026, 11, 30, 12)
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString()

describe("dateFormat", () => {
  it("counts minutes, hours and days within a week, then shows the date", () => {
    const { relative } = dateFormat("en", NOW)
    expect(relative(ago(10))).toBe("now")
    expect(relative(ago(5 * 60))).toBe("5 min. ago")
    expect(relative(ago(3 * 3600))).toBe("3 hr. ago")
    expect(relative(ago(2 * 86400))).toBe("2 days ago")
    expect(relative(ago(10 * 86400))).toBe("Dec 20, 2026")
  })

  it("does not show the future when the clocks differ", () => {
    expect(dateFormat("en", NOW).relative(ago(-90))).toBe("now")
  })

  it("gives the full date with the time", () => {
    expect(dateFormat("en", NOW).full(new Date(NOW).toISOString())).toContain("December 30, 2026")
  })

  it("accepts Medusa's language names, which Intl rejects", () => {
    expect(dateFormat("ptBR", NOW).relative(ago(10 * 86400))).toContain("2026")
    expect(dateFormat("ru", NOW).relative(ago(5 * 60))).toBe("5 мин. назад")
    expect(dateFormat("not a language", NOW).relative(ago(10))).toBe("now")
  })
})
