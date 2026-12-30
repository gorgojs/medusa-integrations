/** Fails on purpose every five minutes, to show what a failed scheduled job looks like. */
export default async function demoFailedJob() {
  throw new Error("demo: scheduled job failed")
}

export const config = { name: "demo-failed", schedule: "*/5 * * * *" }
