"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { breakBackend } from "./actions"

const BACKEND = {
  throw: "Error 500 in a route, seen on both sides",
  "medusa-error": "Error 400 in a route, seen on both sides",
  levels: "One log of every level",
  subscriber: "Failed subscriber",
  uncaught: "Uncaught exception",
  rejection: "Unhandled rejection",
  exit: "Last error, then the process exits",
}

export default function MonitoringDemo() {
  const router = useRouter()
  const [broken, setBroken] = useState(false)
  const [last, setLast] = useState("")
  if (broken) throw new Error("demo: browser render failed")

  const button = (id: string, label: string, onClick: () => void) => (
    <li key={id}>
      <button
        className="underline"
        data-testid={`monitoring-${id}`}
        onClick={() => {
          setLast(label)
          onClick()
        }}
      >
        {label}
      </button>
    </li>
  )

  return (
    <div className="content-container flex flex-col gap-6 py-12">
      <h1 className="text-2xl">Monitoring demo</h1>
      <section>
        <h2 className="mb-2 text-lg">Backend</h2>
        <ul className="flex flex-col gap-2">
          {Object.entries(BACKEND).map(([fault, label]) =>
            button(fault, label, () => void breakBackend(fault))
          )}
        </ul>
      </section>
      <section>
        <h2 className="mb-2 text-lg">Storefront</h2>
        <ul className="flex flex-col gap-2">
          {button("handler", "Error in a click handler", () => {
            throw new Error("demo: browser handler failed")
          })}
          {button("console", "console.error in the browser", () =>
            console.error("demo: browser console.error")
          )}
          {button("server", "Error in a server component", () =>
            router.push("?fault=server")
          )}
          {button("render", "Error while rendering", () => setBroken(true))}
        </ul>
      </section>
      <p data-testid="monitoring-last">{last && `Done: ${last}`}</p>
    </div>
  )
}
