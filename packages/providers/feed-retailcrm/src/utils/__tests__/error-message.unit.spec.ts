import { errorMessage } from "../error-message"

describe("errorMessage", () => {
  it("reads an Error, a serialized error and a string", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom")
    expect(errorMessage({ message: "serialized", name: "Error" })).toBe("serialized")
    expect(errorMessage("plain")).toBe("plain")
  })

  it("falls back to JSON and then to String", () => {
    expect(errorMessage({ code: 1 })).toBe('{"code":1}')
    expect(errorMessage({ message: "" })).toBe('{"message":""}')
    expect(errorMessage(undefined)).toBe("undefined")
    const circular: any = {}
    circular.self = circular
    expect(errorMessage(circular)).toBe("[object Object]")
  })
})
