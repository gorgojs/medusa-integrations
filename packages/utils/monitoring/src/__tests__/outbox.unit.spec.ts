import http from "node:http"
import type { AddressInfo } from "node:net"
import { createOutbox } from "../outbox"

type Received = { path?: string; authorization?: string; body: string }

async function service(statuses: number[]) {
  const received: Received[] = []
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on("data", (chunk) => chunks.push(chunk)).on("end", () => {
      received.push({
        path: req.url,
        authorization: req.headers.authorization,
        body: Buffer.concat(chunks).toString("utf8"),
      })
      res.statusCode = statuses.shift() ?? 200
      res.end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const { port } = server.address() as AddressInfo
  return {
    received,
    outbox: createOutbox(`http://localhost:${port}`, "secret"),
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

const entry = (message: string) => ({ source: "logger" as const, level: "info", message, request_id: "req-1" })

it("sends entries with the key", async () => {
  const { received, outbox, close } = await service([])
  outbox.enqueue(entry("привет"))
  await outbox.flush()
  await close()
  expect(received).toHaveLength(1)
  expect(received[0]).toMatchObject({ path: "/v1/logs", authorization: "Bearer secret" })
  expect(received[0].body).toContain("привет")
  expect(received[0].body).toContain("req-1")
})

it("keeps entries through an outage and sends them once", async () => {
  const { received, outbox, close } = await service([503])
  outbox.enqueue(entry("first"))
  await outbox.flush()
  expect(outbox.stats).toMatchObject({ sent: 0, dropped: 0, lastError: "HTTP 503" })
  outbox.enqueue(entry("second"))
  await outbox.flush()
  await close()
  expect(received).toHaveLength(2)
  expect(received[1].body).toMatch(/first[\s\S]*second/)
  expect(outbox.stats.sent).toBe(2)
})

it("drops a batch the service refuses instead of repeating it", async () => {
  const { received, outbox, close } = await service([401])
  outbox.enqueue(entry("x"))
  await outbox.flush()
  await outbox.flush()
  await close()
  expect(received).toHaveLength(1)
  expect(outbox.stats).toMatchObject({ sent: 0, dropped: 1 })
})

it("drops the oldest entries when the queue is full", async () => {
  const { received, outbox, close } = await service([])
  for (let i = 0; i < 5_001; i++) outbox.enqueue(entry(`<${i}>`))
  expect(outbox.stats.dropped).toBe(1)
  await outbox.flush()
  await close()
  const all = received.map(({ body }) => body).join("")
  expect(all).not.toContain("<0>")
  expect(all).toContain("<5000>")
})
