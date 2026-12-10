import middlewares from "../middlewares"
import { adminRetailcrmFeedsMiddlewares } from "../admin/retailcrm-feeds/middlewares"
import { adminRetailcrmFeedByIdMiddlewares } from "../admin/retailcrm-feeds/[id]/middlewares"
import * as listQueryConfig from "../admin/retailcrm-feeds/query-config"
import * as byIdQueryConfig from "../admin/retailcrm-feeds/[id]/query-config"

const routes = [...adminRetailcrmFeedsMiddlewares, ...adminRetailcrmFeedByIdMiddlewares]

describe("admin route middlewares", () => {
  it("registers every admin route once, under its own method and path", () => {
    expect(
      routes.map(({ method, matcher }) => `${([] as string[]).concat(method ?? []).join()} ${matcher}`)
    ).toEqual([
      "GET /admin/retailcrm-feeds",
      "POST /admin/retailcrm-feeds",
      "GET /admin/retailcrm-feeds/:id",
      "POST /admin/retailcrm-feeds/:id",
    ])
  })

  it("exposes them through the middlewares of the plugin", () => {
    expect((middlewares as { routes: unknown[] }).routes).toHaveLength(routes.length)
  })

  it("validates the body before the query where a body is sent", () => {
    for (const route of routes.filter((item) => item.method?.includes("POST"))) {
      expect(route.middlewares).toHaveLength(2)
    }
    for (const route of routes.filter((item) => item.method?.includes("GET"))) {
      expect(route.middlewares).toHaveLength(1)
    }
  })
})

describe("query config", () => {
  it("lists feeds without their settings, 20 at a time", () => {
    expect(listQueryConfig.listTransformQueryConfig).toMatchObject({ isList: true, defaultLimit: 20 })
    expect(listQueryConfig.listTransformQueryConfig.defaults).not.toContain("settings")
  })

  it("retrieves one feed with its settings and the last error", () => {
    for (const config of [listQueryConfig.retrieveTransformQueryConfig, byIdQueryConfig.retrieveTransformQueryConfig]) {
      expect(config.isList).toBe(false)
      expect(config.defaults).toEqual(
        expect.arrayContaining(["id", "file_key", "settings", "last_error", "last_error_at"])
      )
    }
  })
})
