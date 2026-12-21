import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals"

const licenseState = jest.fn<(name: string) => { state?: string; reason?: string; active?: boolean } | undefined>(() => undefined)
// Not hoisted above the imports, so the service is required after the mock is in place.
jest.doMock("@gorgo/license", () => ({
  licenseState: (name: string) => licenseState(name),
}))
const { GorgoEventLogProvider } = require("../service") as typeof import("../service")

const record = {
  id: "01JC0000000000000000000000",
  time: Date.now(),
  level: "info" as const,
  name: "test.event",
  message: "test",
  source: "app",
  instanceId: null,
  runId: null,
  status: null,
  durationMs: null,
  attributes: {},
}

/** The provider with its requests captured instead of sent. */
function provider(options: { license?: string } = {}) {
  const calls: { url: string; init: RequestInit }[] = []
  const instance = new GorgoEventLogProvider({}, options)
  instance.fetch_ = async (input, init) => {
    calls.push({ url: String(input), init: init ?? {} })
    return new Response(null, { status: 204 })
  }
  return { instance, calls }
}

describe("event-log-gorgo", () => {
  const env = { ...process.env }
  beforeEach(() => {
    delete process.env.GORGO_LICENSE_KEY
    delete process.env.GORGO_EVENTS_URL
  })
  afterEach(() => {
    process.env = { ...env }
  })

  it("needs no options", () => {
    expect(() => GorgoEventLogProvider.validateOptions()).not.toThrow()
  })

  it("is off without a key and says why, without calling Gorgo", async () => {
    const { instance, calls } = provider()
    expect(instance.enabled()).toEqual({ ok: false, detail: expect.stringContaining("GORGO_LICENSE_KEY") })
    expect(await instance.check()).toEqual(instance.enabled())
    expect(calls).toHaveLength(0)
  })

  it("sends OTLP to the gateway with the key from GORGO_LICENSE_KEY", async () => {
    process.env.GORGO_LICENSE_KEY = " gorgo_live_env "
    const { instance, calls } = provider()
    expect(instance.enabled()).toEqual({ ok: true })
    await instance.export([record], { "service.name": "medusa" })
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(`https://i.gorgojs.com/v1/logs`)
    expect(calls[0].init.headers).toMatchObject({
      Authorization: "Bearer gorgo_live_env",
      "Content-Type": "application/x-protobuf",
    })
  })

  it("reads the journal from the gateway's own path with the key", async () => {
    process.env.GORGO_LICENSE_KEY = "gorgo_live_env"
    const { instance, calls } = provider()
    instance.fetch_ = async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} })
      return new Response("", { status: 200 })
    }
    await instance.count({} as any)
    expect(calls[0].url).toBe("https://i.gorgojs.com/v1/logs/query")
    expect(calls[0].init.headers).toMatchObject({ Authorization: "Bearer gorgo_live_env" })
  })

  it("prefers the key from options", async () => {
    process.env.GORGO_LICENSE_KEY = "gorgo_live_env"
    const { instance, calls } = provider({ license: "gorgo_live_option" })
    await instance.export([record], {})
    expect(calls[0].init.headers).toMatchObject({ Authorization: "Bearer gorgo_live_option" })
  })

  it("sends the journal and the catalogs to the domain of the key", async () => {
    const { instance, calls } = provider({ license: `gorgo_live_ru_${"a".repeat(48)}` })
    await instance.export([record], {})
    expect(calls[0].url).toBe(`https://i.gorgojs.ru/v1/logs`)
    instance.onSource(source("app:demo", "h1"))
    await new Promise((resolve) => setTimeout(resolve, 1100))
    expect(calls.map((c) => c.url)).toContain(`https://api.gorgojs.ru/v1/event-log/sources`)
    await instance.shutdown()
  })

  it("takes another gateway from GORGO_EVENTS_URL", async () => {
    process.env.GORGO_EVENTS_URL = "https://staging.example.test/"
    const { instance, calls } = provider({ license: "gorgo_test_key" })
    await instance.export([record], {})
    expect(calls[0].url).toBe("https://staging.example.test/v1/logs")
  })

  const sent = (calls: { init: RequestInit }[]) => Buffer.from(calls[0].init.body as Uint8Array).toString("latin1")

  it("names the backend host from MEDUSA_BACKEND_URL and leaves the environment to the gateway", async () => {
    process.env.MEDUSA_BACKEND_URL = "https://API.shop.ru/"
    const { instance, calls } = provider({ license: "gorgo_test_key" })
    await instance.export([record], {})
    expect(sent(calls)).toContain("gorgo.host")
    expect(sent(calls)).toContain("api.shop.ru")
    expect(sent(calls)).not.toContain("gorgo.environment.id")
  })

  it("takes the host from admin.backendUrl without MEDUSA_BACKEND_URL", async () => {
    delete process.env.MEDUSA_BACKEND_URL
    const instance = new GorgoEventLogProvider({ configModule: { admin: { backendUrl: "https://shop.example" } } }, { license: "gorgo_test_key" })
    const calls: { url: string; init: RequestInit }[] = []
    instance.fetch_ = async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} })
      return new Response(null, { status: 204 })
    }
    await instance.export([record], {})
    expect(sent(calls)).toContain("shop.example")
  })

  it("names no host while the backend URL is a path or unset", async () => {
    delete process.env.MEDUSA_BACKEND_URL
    const { instance, calls } = provider({ license: "gorgo_test_key" })
    await instance.export([record], {})
    expect(sent(calls)).not.toContain("gorgo.host")
  })
})

type Info = Parameters<InstanceType<typeof GorgoEventLogProvider>["onSource"]>[0]

function source(name: string, hash: string, extra: Partial<Info> = {}): Info {
  return {
    source: name,
    hash,
    catalog: { [`${name}.done`]: { label: "done" } },
    translations: { en: { done: "Done" }, ru: { done: "Готово" } },
    ...extra,
  }
}

type Reply = { status?: number; missing?: string[]; headers?: Record<string, string> } | Error

/** The provider with the catalog requests answered from `replies`, in order; then `{ missing: [] }`. */
function uploader(replies: Reply[] = [], options: { license?: string } = { license: "gorgo_test_key" }) {
  const calls: { url: string; init: RequestInit; body: { sources: Record<string, unknown>[] } }[] = []
  const warn = jest.fn<(message: string) => void>()
  const instance = new GorgoEventLogProvider({ logger: { warn } }, options)
  instance.fetch_ = async (input, init) => {
    calls.push({ url: String(input), init: init ?? {}, body: JSON.parse(String(init?.body)) })
    const reply = replies.shift() ?? {}
    if (reply instanceof Error) throw reply
    return new Response(JSON.stringify({ missing: reply.missing ?? [] }), {
      status: reply.status ?? 200,
      headers: reply.headers,
    })
  }
  return { instance, calls, warn }
}

describe("event-log-gorgo: catalogs", () => {
  const env = { ...process.env }
  beforeEach(() => {
    jest.useFakeTimers()
    delete process.env.GORGO_LICENSE_KEY
    delete process.env.GORGO_API_URL
  })
  afterEach(() => {
    jest.useRealTimers()
    process.env = { ...env }
  })

  it("sends nothing while the provider is off", async () => {
    const { instance, calls } = uploader([], {})
    instance.onSource(source("integration:1c", "h1"))
    await jest.advanceTimersByTimeAsync(10_000)
    expect(calls).toHaveLength(0)
  })

  it("sends the sources of a start in one request, with the key and without content, and leaves medusa out", async () => {
    const { instance, calls } = uploader()
    instance.onSource(source("integration:1c", "h1", { label: "1C", package: { name: "@gorgo-store/medusa-erp-1c", version: "0.3.0" } }))
    instance.onSource(source("integration:yookassa-pro", "h2"))
    instance.onSource(source("medusa", "h4"))
    instance.onSource(source("app:demo", "h3"))
    await jest.advanceTimersByTimeAsync(1000)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(`https://api.gorgojs.com/v1/event-log/sources`)
    expect(calls[0].init.method).toBe("POST")
    expect(calls[0].init.headers).toMatchObject({
      Authorization: "Bearer gorgo_test_key",
      "Content-Type": "application/json",
    })
    expect(calls[0].body.sources).toEqual([
      { source: "integration:1c", hash: "h1", label: "1C", package: { name: "@gorgo-store/medusa-erp-1c", version: "0.3.0" } },
      { source: "integration:yookassa-pro", hash: "h2" },
      { source: "app:demo", hash: "h3" },
    ])
  })

  it("sends the content of only the catalogs Gorgo misses", async () => {
    const { instance, calls } = uploader([{ missing: ["h2"] }])
    instance.onSource(source("integration:1c", "h1"))
    instance.onSource(source("app:demo", "h2"))
    await jest.advanceTimersByTimeAsync(1000)
    expect(calls).toHaveLength(2)
    expect(calls[1].body.sources).toEqual([
      {
        source: "app:demo",
        hash: "h2",
        catalog: { "app:demo.done": { label: "done" } },
        translations: { en: { done: "Done" }, ru: { done: "Готово" } },
      },
    ])
  })

  it("does not send the same source twice, but sends a changed label, package or hash", async () => {
    const { instance, calls } = uploader()
    instance.onSource(source("app:demo", "h1"))
    await jest.advanceTimersByTimeAsync(1000)
    instance.onSource(source("app:demo", "h1"))
    await jest.advanceTimersByTimeAsync(10_000)
    expect(calls).toHaveLength(1)

    instance.onSource(source("app:demo", "h1", { label: "Demo" }))
    await jest.advanceTimersByTimeAsync(1000)
    instance.onSource(source("app:demo", "h1", { label: "Demo", package: { name: "demo", version: "1.0.1" } }))
    await jest.advanceTimersByTimeAsync(1000)
    instance.onSource(source("app:demo", "h2", { label: "Demo", package: { name: "demo", version: "1.0.1" } }))
    await jest.advanceTimersByTimeAsync(1000)
    expect(calls.map((c) => c.body.sources[0])).toEqual([
      { source: "app:demo", hash: "h1" },
      { source: "app:demo", hash: "h1", label: "Demo" },
      { source: "app:demo", hash: "h1", label: "Demo", package: { name: "demo", version: "1.0.1" } },
      { source: "app:demo", hash: "h2", label: "Demo", package: { name: "demo", version: "1.0.1" } },
    ])
  })

  it("sends at most 20 sources in a request", async () => {
    const { instance, calls } = uploader()
    for (let i = 0; i < 25; i++) instance.onSource(source(`app:s${i}`, `h${i}`))
    await jest.advanceTimersByTimeAsync(1000)
    await jest.advanceTimersByTimeAsync(1)
    expect(calls.map((c) => c.body.sources.length)).toEqual([20, 5])
  })

  it("retries a 503 and a network error with a growing pause, warning once", async () => {
    const { instance, calls, warn } = uploader([{ status: 503 }, new Error("ECONNREFUSED")])
    instance.onSource(source("app:demo", "h1"))
    await jest.advanceTimersByTimeAsync(1000)
    expect(calls).toHaveLength(1)
    await jest.advanceTimersByTimeAsync(1000)
    expect(calls).toHaveLength(2)
    await jest.advanceTimersByTimeAsync(1999)
    expect(calls).toHaveLength(2)
    await jest.advanceTimersByTimeAsync(1)
    expect(calls).toHaveLength(3)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain("503")
  })

  it("retries a 404, while the route is not deployed yet", async () => {
    const { instance, calls } = uploader([{ status: 404 }])
    instance.onSource(source("app:demo", "h1"))
    await jest.advanceTimersByTimeAsync(2000)
    expect(calls).toHaveLength(2)
  })

  it("waits the retry-after of a 429", async () => {
    const { instance, calls } = uploader([{ status: 429, headers: { "retry-after": "30" } }])
    instance.onSource(source("app:demo", "h1"))
    await jest.advanceTimersByTimeAsync(1000)
    await jest.advanceTimersByTimeAsync(29_999)
    expect(calls).toHaveLength(1)
    await jest.advanceTimersByTimeAsync(1)
    expect(calls).toHaveLength(2)
  })

  it("retries when Gorgo still misses a catalog after it was sent", async () => {
    const { instance, calls, warn } = uploader([{ missing: ["h1"] }, { missing: ["h1"] }])
    instance.onSource(source("app:demo", "h1"))
    await jest.advanceTimersByTimeAsync(1000)
    expect(calls).toHaveLength(2)
    expect(warn).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(1000)
    expect(calls).toHaveLength(3)
  })

  it("stops after a 401 and warns once", async () => {
    const { instance, calls, warn } = uploader([{ status: 401 }])
    instance.onSource(source("app:demo", "h1"))
    await jest.advanceTimersByTimeAsync(1000)
    instance.onSource(source("app:other", "h2"))
    await jest.advanceTimersByTimeAsync(600_000)
    expect(calls).toHaveLength(1)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain("GORGO_LICENSE_KEY")
  })

  it("drops a batch Gorgo finds too large and warns with its size", async () => {
    const { instance, calls, warn } = uploader([{ missing: ["h1"] }, { status: 413 }])
    instance.onSource(source("app:demo", "h1"))
    await jest.advanceTimersByTimeAsync(600_000)
    expect(calls).toHaveLength(2)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toMatch(/\d+ bytes/)
  })

  it("takes another address from GORGO_API_URL", async () => {
    process.env.GORGO_API_URL = "http://localhost:9000/"
    const { instance, calls } = uploader()
    instance.onSource(source("app:demo", "h1"))
    await jest.advanceTimersByTimeAsync(1000)
    expect(calls[0].url).toBe("http://localhost:9000/v1/event-log/sources")
  })

  it("waits for the request in flight on shutdown and sends nothing after", async () => {
    const { instance, calls } = uploader()
    let release!: () => void
    const original = instance.fetch_
    instance.fetch_ = async (input, init) => {
      await new Promise<void>((resolve) => (release = resolve))
      return original(input, init)
    }
    instance.onSource(source("app:demo", "h1"))
    await jest.advanceTimersByTimeAsync(1000)
    const done = instance.shutdown()
    release()
    await done
    instance.onSource(source("app:other", "h2"))
    await jest.advanceTimersByTimeAsync(10_000)
    expect(calls).toHaveLength(1)
  })
})

type GatewayReply = { status?: number; headers?: Record<string, string>; body?: string }

/** The provider with its batches answered from `replies`, in order; then a plain 200. */
function gateway(replies: GatewayReply[] = [], license = "gorgo_test_key") {
  const calls: string[] = []
  const warn = jest.fn<(message: string) => void>()
  const instance = new GorgoEventLogProvider({ logger: { warn } }, { license })
  instance.fetch_ = async (input, init) => {
    if (String(input).endsWith("/v1/event-log/sources")) {
      return new Response(JSON.stringify({ missing: [] }), { status: 200 })
    }
    calls.push(Buffer.from(init?.body as Uint8Array).toString("latin1"))
    const reply = replies.shift() ?? {}
    return new Response(reply.body ?? null, { status: reply.status ?? 200, headers: reply.headers })
  }
  return { instance, calls, warn }
}

const from = (src: string, id = "01JC0000000000000000000000") => ({ ...record, id, source: src })

describe("event-log-gorgo: subscription", () => {
  const MINUTE = 60_000
  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(new Date("2026-11-13T00:00:00.000Z"))
    licenseState.mockReturnValue(undefined)
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it("drops batches for five minutes after a 402, warning once, then asks again", async () => {
    const { instance, calls, warn } = gateway([
      { status: 402, body: JSON.stringify({ code: "event_log_subscription_required" }) },
    ])
    await expect(instance.export([record], {})).rejects.toThrow("no events of this project")
    await expect(instance.export([record], {})).rejects.toThrow("no events of this project")
    expect(calls).toHaveLength(1)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(instance.notices()).toEqual([
      expect.objectContaining({
        level: "error",
        code: "subscription_required",
        action: { code: "subscribe", href: "https://app.gorgojs.com" },
      }),
    ])
    expect(await instance.check()).toEqual({ ok: false, detail: expect.stringContaining("no events of this project") })

    jest.setSystemTime(Date.now() + 5 * MINUTE + 1)
    await instance.export([record], {})
    expect(calls).toHaveLength(2)
    expect(instance.notices()).toEqual([])
  })

  it("names a 401 and a used-up quota in check()", async () => {
    const rejected = gateway([{ status: 401 }])
    await expect(rejected.instance.export([record], {})).rejects.toThrow()
    expect(await rejected.instance.check()).toEqual({ ok: false, detail: expect.stringContaining("project key") })

    const full = gateway([{ status: 402, body: JSON.stringify({ code: "quota_exceeded" }) }])
    await expect(full.instance.export([record], {})).rejects.toThrow("quota")
    expect(full.instance.notices()).toEqual([expect.objectContaining({ code: "quota_exceeded", action: expect.objectContaining({ code: "upgrade" }) })])
  })

  it("leaves a source the gateway refused out of the next batches for five minutes", async () => {
    const { instance, calls, warn } = gateway([
      { headers: { "Gorgo-Event-Log-Rejected": "integration:1c=plugin_subscription_inactive" } },
    ])
    await instance.export([from("integration:1c"), from("app:demo")], {})
    await instance.export([from("integration:1c"), from("plugin:tkassa")], {})
    expect(calls[1]).not.toContain("integration:1c")
    expect(calls[1]).toContain("plugin:tkassa")
    expect(warn).toHaveBeenCalledTimes(1)
    expect(instance.notices()).toEqual([
      expect.objectContaining({ code: "sources_rejected", sources: ["integration:1c"] }),
    ])

    // Only refused sources in a batch: nothing goes out.
    await instance.export([from("integration:1c")], {})
    expect(calls).toHaveLength(2)

    jest.setSystemTime(Date.now() + 5 * MINUTE + 1)
    await instance.export([from("integration:1c")], {})
    expect(calls[2]).toContain("integration:1c")
  })

  it("does not send a plugin whose subscription the license check found ended", async () => {
    licenseState.mockImplementation((name) => (name === "@gorgo-store/medusa-erp-1c" ? { active: false } : { active: true }))
    const { instance, calls } = gateway()
    instance.onSource(source("integration:1c", "h1", { package: { name: "@gorgo-store/medusa-erp-1c", version: "1.0.0" } }))
    instance.onSource(source("plugin:tkassa", "h2", { package: { name: "@gorgo-store/medusa-payment-tkassa", version: "1.0.0" } }))
    await instance.export([from("integration:1c"), from("plugin:tkassa"), from("app:demo")], {})
    expect(calls[0]).not.toContain("integration:1c")
    expect(calls[0]).toContain("plugin:tkassa")
    expect(calls[0]).toContain("app:demo")
    expect(instance.notices()).toEqual([expect.objectContaining({ code: "sources_rejected", sources: ["integration:1c"] })])
    await instance.shutdown()
  })

  it("does not send a plugin the project never subscribed to and does not call its subscription ended", async () => {
    licenseState.mockImplementation((name) =>
      name === "@gorgo-store/sandbox-medusa-payment" ? { state: "failed", reason: "no_subscription", active: false } : undefined
    )
    const { instance, calls } = gateway()
    instance.onSource(source("plugin:tkassa", "h2", { package: { name: "@gorgo-store/sandbox-medusa-payment", version: "1.0.0" } }))
    await instance.export([from("plugin:tkassa"), from("app:demo")], {})
    expect(calls[0]).not.toContain("plugin:tkassa")
    expect(instance.notices()).toEqual([
      expect.objectContaining({ level: "info", code: "sources_need_tariff", sources: ["plugin:tkassa"] }),
    ])
    await instance.shutdown()
  })

  it("tells a source the plan does not cover apart from a plugin whose subscription ended", async () => {
    const { instance } = gateway([
      { headers: { "Gorgo-Event-Log-Rejected": "integration:1c=plugin_subscription_inactive, app:demo=tariff_required" } },
    ])
    await instance.export([from("integration:1c"), from("app:demo")], {})
    expect(instance.notices()).toEqual([
      expect.objectContaining({ code: "sources_rejected", sources: ["integration:1c"] }),
      expect.objectContaining({ level: "info", code: "sources_need_tariff", sources: ["app:demo"] }),
    ])
  })

  it("points the notices to the cabinet of the key's domain", async () => {
    const { instance } = gateway([{ status: 402, body: JSON.stringify({ code: "event_log_subscription_required" }) }], `gorgo_live_ru_${"a".repeat(48)}`)
    await expect(instance.export([record], {})).rejects.toThrow()
    expect(instance.notices()).toEqual([
      expect.objectContaining({ code: "subscription_required", action: { code: "subscribe", href: "https://app.gorgojs.ru" } }),
    ])
  })

  it("leaves out the sources of a used up bucket and says so apart from ended subscriptions", async () => {
    const { instance } = gateway([{ headers: { "Gorgo-Event-Log-Rejected": "app:demo=quota_exceeded, medusa=quota_exceeded" } }])
    await instance.export([record], {})
    expect(instance.notices()).toEqual([
      expect.objectContaining({ level: "warning", code: "sources_over_quota", sources: ["app:demo", "medusa"], action: expect.objectContaining({ code: "upgrade" }) }),
    ])
  })

  it("says when the quota keeps only warnings and errors", async () => {
    const { instance } = gateway([{ headers: { "Gorgo-Event-Log-Quota": "limited" } }])
    await instance.export([record], {})
    expect(instance.notices()).toEqual([expect.objectContaining({ code: "quota_limited" })])
  })

  it("points the upgrade button to the project page the gateway names", async () => {
    const { instance } = gateway([{ headers: { "Gorgo-Event-Log-Quota": "limited", "Gorgo-Event-Log-Project-Url": "https://app.gorgojs.com/projects/p1" } }])
    await instance.export([record], {})
    expect(instance.notices()).toEqual([
      expect.objectContaining({ code: "quota_limited", action: { code: "upgrade", href: "https://app.gorgojs.com/projects/p1" } }),
    ])
  })

  it("accepts http only for localhost and falls back to the dashboard otherwise", async () => {
    const local = gateway([{ headers: { "Gorgo-Event-Log-Quota": "limited", "Gorgo-Event-Log-Project-Url": "http://localhost:3000/p" } }])
    await local.instance.export([record], {})
    expect(local.instance.notices()).toEqual([expect.objectContaining({ action: { code: "upgrade", href: "http://localhost:3000/p" } })])

    for (const bad of ["http://evil.example/p", "javascript:alert(1)", "not a url"]) {
      const { instance } = gateway([{ headers: { "Gorgo-Event-Log-Quota": "limited", "Gorgo-Event-Log-Project-Url": bad } }])
      await instance.export([record], {})
      expect(instance.notices()).toEqual([expect.objectContaining({ action: { code: "upgrade", href: expect.stringMatching(/^https:\/\/app\.gorgojs\./) } })])
    }
  })

  it("speaks about the spend cap when the gateway says the cap is reached", async () => {
    const { instance } = gateway([
      { headers: { "Gorgo-Event-Log-Quota": "limited", "Gorgo-Event-Log-Quota-Limit": "cap", "Gorgo-Event-Log-Project-Url": "https://app.gorgojs.com/projects/p1" } },
    ])
    await instance.export([record], {})
    expect(instance.notices()).toEqual([
      expect.objectContaining({ code: "quota_cap", action: { code: "cap", href: "https://app.gorgojs.com/projects/p1" } }),
    ])
  })

  it("falls back to the dashboard for the cap notice without a project url", async () => {
    const { instance } = gateway([{ headers: { "Gorgo-Event-Log-Quota": "limited", "Gorgo-Event-Log-Quota-Limit": "cap" } }])
    await instance.export([record], {})
    expect(instance.notices()).toEqual([expect.objectContaining({ code: "quota_cap", action: expect.objectContaining({ code: "cap" }) })])
  })

  it("keeps the old notice when the gateway sends neither header", async () => {
    const { instance } = gateway([{ headers: { "Gorgo-Event-Log-Quota": "limited" } }])
    await instance.export([record], {})
    expect(instance.notices()).toEqual([expect.objectContaining({ code: "quota_limited", action: { code: "upgrade", href: expect.stringMatching(/^https:\/\/app\.gorgojs\./) } })])
  })
})
