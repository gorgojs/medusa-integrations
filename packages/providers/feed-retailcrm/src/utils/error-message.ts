/**
 * The message of anything thrown. A workflow run rethrows a step's error
 * serialized, as a plain object with `message`, not an `Error` instance.
 */
export const errorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message
  }
  if (error && typeof error === "object" && "message" in error) {
    const { message } = error as { message: unknown }
    if (typeof message === "string" && message) {
      return message
    }
  }
  if (typeof error === "string") {
    return error
  }
  try {
    return JSON.stringify(error) ?? String(error)
  } catch {
    return String(error)
  }
}
