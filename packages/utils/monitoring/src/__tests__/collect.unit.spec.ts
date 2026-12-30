import http from "node:http"
import type { AddressInfo } from "node:net"
import winston from "winston"
import type { LogEntry, MonitoringOptions } from "../types"

// Every test gets a fresh module: the collector patches console and subscribes for the whole process
const methods = ["debug", "log", "info", "warn", "error"] as const
const originals = Object.fromEntries(methods.map((name) => [name, console[name]]))

function start(options: MonitoringOptions = {}) {
  const entries: LogEntry[] = []
  for (const name of methods) console[name] = () => {}
  const loggerInstance_ = winston.createLogger({
    level: "error",
    levels: winston.config.npm.levels,
    transports: [new winston.transports.Console({ silent: true })],
  })
  jest.isolateModules(() => {
    require("../collect").collect({ loggerInstance_ }, (entry: LogEntry) => entries.push(entry), {
      level: "info",
      requests: "all",
      ...options,
    })
  })
  return { entries, logger: loggerInstance_ }
}

afterEach(() => {
  Object.assign(console, originals)
  process.removeAllListeners("uncaughtExceptionMonitor")
})

const levels = (entries: LogEntry[]) => entries.map((entry) => entry.level)

describe("level", () => {
  it("does not depend on the level of the store's own logger", () => {
    const { entries, logger } = start({ level: "info" })
    for (const level of ["error", "warn", "info", "http", "debug", "silly"]) logger.log(level, level)
    expect(levels(entries)).toEqual(["error", "warn", "info"])
  })

  it("applies to console as well", () => {
    const { entries } = start({ level: "warn" })
    console.debug("d")
    console.log("l")
    console.warn("w")
    console.error("e")
    expect(levels(entries)).toEqual(["warn", "error"])
  })

  it("sends everything with debug", () => {
    const { entries, logger } = start({ level: "debug" })
    logger.log("debug", "d")
    console.debug("d")
    expect(entries).toHaveLength(2)
  })

  it("lets an entry with a stack through at any level", () => {
    const { entries, logger } = start({ level: "error" })
    logger.log({ level: "warn", message: "subscriber failed", stack: "Error: x\n    at y" })
    console.warn("failed", new Error("boom"))
    logger.log("warn", "no stack")
    expect(entries.map((entry) => entry.message)).toEqual(["subscriber failed", "failed boom"])
    expect(entries[1].stack).toContain("Error: boom")
  })
})

describe("beforeSend", () => {
  it("changes and drops entries", () => {
    const { entries, logger } = start({
      beforeSend: (entry) => (entry.message === "noise" ? null : { ...entry, message: "hidden" }),
    })
    logger.info("noise")
    logger.info("secret")
    expect(entries.map((entry) => entry.message)).toEqual(["hidden"])
  })

  it("does not send an entry it failed on, and does not break the store", () => {
    const { entries } = start({
      beforeSend: () => {
        throw new Error("bad filter")
      },
    })
    expect(() => console.error("x")).not.toThrow()
    expect(entries).toEqual([])
  })
})

describe("requests", () => {
  async function run(requests: MonitoringOptions["requests"]) {
    const { entries } = start({ requests })
    const server = http.createServer((req: any, res) => {
      req.requestId = req.headers["x-request-id"]
      console.error("inside")
      res.statusCode = Number(req.url!.slice(1, 4)) || 200
      res.end()
    })
    await new Promise<void>((resolve) => server.listen(0, resolve))
    const { port } = server.address() as AddressInfo
    for (const path of ["200?token=secret", "404", "500", "health"]) {
      await (await fetch(`http://localhost:${port}/${path}`, { headers: { "x-request-id": path.slice(0, 3) } })).text()
    }
    await new Promise((resolve) => server.close(resolve))
    return {
      requests: entries.filter((entry) => entry.source === "http"),
      logs: entries.filter((entry) => entry.source === "console"),
    }
  }

  it("sends every request without its query, except /health", async () => {
    const { requests } = await run("all")
    expect(requests.map(({ path, level }) => [path, level])).toEqual([
      ["/200", "info"],
      ["/404", "info"],
      ["/500", "error"],
    ])
  })

  it("sends only failed ones", async () => {
    const { requests } = await run("errors")
    expect(requests.map(({ status }) => status)).toEqual([404, 500])
  })

  it("keeps request_id on the logs when no request is sent", async () => {
    const { requests, logs } = await run("none")
    expect(requests).toEqual([])
    expect(logs.map((entry) => entry.request_id)).toEqual(["200", "404", "500", "hea"])
  })
})
