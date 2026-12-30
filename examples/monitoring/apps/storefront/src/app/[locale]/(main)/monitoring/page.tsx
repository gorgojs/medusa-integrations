import { Metadata } from "next"
import MonitoringDemo from "./demo"

export const metadata: Metadata = {
  title: "Monitoring demo",
  robots: { index: false },
}

export const dynamic = "force-dynamic"

/** Failures on demand. For this example only, not for a real store. */
export default async function MonitoringPage(props: {
  searchParams: Promise<{ fault?: string }>
}) {
  const { fault } = await props.searchParams
  if (fault === "server") throw new Error("demo: server component failed")

  return <MonitoringDemo />
}
