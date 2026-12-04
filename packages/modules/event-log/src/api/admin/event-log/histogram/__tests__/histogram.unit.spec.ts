import { describe, expect, it } from "@jest/globals"
import { fillBuckets, histogramStep } from "../route"

describe("histogramStep", () => {
  it("picks a round step that keeps the chart within about sixty bars", () => {
    expect(histogramStep(2 * 60_000)).toBe(2_000)
    expect(histogramStep(3_600_000)).toBe(60_000)
    expect(histogramStep(86_400_000)).toBe(30 * 60_000)
    expect(histogramStep(7 * 86_400_000)).toBe(3 * 3_600_000)
    expect(histogramStep(30 * 86_400_000)).toBe(12 * 3_600_000)
  })
})

describe("fillBuckets", () => {
  it("returns every slice of the period, empty ones as zeros", () => {
    const step = 60_000
    const start = Date.UTC(2026, 10, 16, 10, 0, 30)
    const found = [{ time: new Date(Date.UTC(2026, 10, 16, 10, 2)).toISOString(), counts: { error: 2 } }]
    const buckets = fillBuckets(found, start, start + 3 * step, step)
    expect(buckets.map((b) => b.time.slice(11, 16))).toEqual(["10:00", "10:01", "10:02", "10:03"])
    expect(buckets.map((b) => b.counts.error ?? 0)).toEqual([0, 0, 2, 0])
  })
})
