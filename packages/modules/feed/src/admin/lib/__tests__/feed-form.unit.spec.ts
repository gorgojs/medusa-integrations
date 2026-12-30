import { canSaveFeed, changedFields, isFileNameValid } from "../feed-form"

const feed = { title: "Main", file_name: "main", schedule: 30, is_active: false }

describe("changedFields", () => {
  it("sends only what was changed", () => {
    expect(changedFields(feed, { ...feed, schedule: 60 })).toEqual({ schedule: 60 })
    expect(changedFields(feed, { ...feed, title: " New ", is_active: true })).toEqual({
      title: "New",
      is_active: true,
    })
    expect(changedFields(feed, feed)).toEqual({})
  })

  it("keeps the old file name of a feed out of the request", () => {
    const old = { ...feed, file_name: "фид 1" }
    expect(changedFields(old, { ...old, schedule: 60 })).toEqual({ schedule: 60 })
  })
})

describe("canSaveFeed", () => {
  it("does not ask to fix an old file name to change the schedule", () => {
    const old = { ...feed, title: null, file_name: "фид 1" }
    expect(canSaveFeed(old, { ...old, title: "", schedule: 60 })).toBe(true)
  })

  it("refuses a changed name that the API would not take", () => {
    expect(canSaveFeed(feed, { ...feed, file_name: "My feed" })).toBe(false)
    expect(canSaveFeed(feed, { ...feed, title: "  " })).toBe(false)
    expect(canSaveFeed(feed, { ...feed, file_name: "my-feed", title: "My" })).toBe(true)
  })
})

describe("isFileNameValid", () => {
  it.each([
    ["main-feed_2", true],
    ["", false],
    ["Main", false],
    ["main.xml", false],
    ["x".repeat(100), true],
    ["x".repeat(101), false],
  ])("%s: %s", (name, valid) => {
    expect(isFileNameValid(name)).toBe(valid)
  })
})
