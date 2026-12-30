/** The address of the backend, which serves the public link of a feed. */
const backendOrigin = (): string => {
  const configured = typeof __BACKEND_URL__ === "string" ? __BACKEND_URL__ : ""
  const origin = /^https?:\/\//.test(configured) ? configured : window.location.origin
  return origin.replace(/\/+$/, "")
}

export const publicUrl = (path: string): string => `${backendOrigin()}${path}`
