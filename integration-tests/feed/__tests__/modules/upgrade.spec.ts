import path from "path"

import { mikroOrmCreateConnection } from "@medusajs/framework/utils"
import { Client } from "@medusajs/framework/pg"
import { createDatabase, dropDatabase } from "pg-god"

const migrationsPath = path.join(
  path.dirname(require.resolve("@gorgo/medusa-feed/modules/feed")),
  "migrations"
)
/** The only migration of feed-yandex 0.4.0. Medusa records it by this name. */
const YANDEX_MIGRATION = "Migration20250530104034"

const credentials = {
  user: process.env.DB_USERNAME ?? "postgres",
  password: process.env.DB_PASSWORD ?? "",
  host: process.env.DB_HOST ?? "localhost",
}
const databaseName = `medusa-feed-upgrade-${process.pid}`
const clientUrl = `postgres://${credentials.user}:${credentials.password}@${credentials.host}/${databaseName}`

jest.setTimeout(120 * 1000)

describe("upgrade from feed-yandex 0.4.0", () => {
  let client: Client

  const migrate = async (to?: string) => {
    const orm = await mikroOrmCreateConnection(
      { clientUrl, snapshot: false } as any,
      [],
      migrationsPath
    )
    await orm.getMigrator().up(to ? { to } : undefined)
    await orm.close(true)
  }

  const rollback = async () => {
    const orm = await mikroOrmCreateConnection(
      { clientUrl, snapshot: false } as any,
      [],
      migrationsPath
    )
    await orm.getMigrator().down()
    await orm.close(true)
  }

  const insert = (id: string, filePath: string | null, settings: unknown) =>
    client.query(
      `insert into "feed" (id, title, file_name, file_path, is_active, schedule, settings)
       values ($1, 'Фид', 'фид 1', $2, true, 60, $3)`,
      [id, filePath, settings === null ? null : JSON.stringify(settings)]
    )

  const feed = async (id: string) =>
    (await client.query(`select * from "feed" where id = $1`, [id])).rows[0]

  beforeAll(async () => {
    await createDatabase({ databaseName }, credentials)
    client = new Client({ connectionString: clientUrl })
    await client.connect()

    await migrate(YANDEX_MIGRATION)
    await insert(
      "01OLD",
      "http://localhost:9000/static/1-%D1%84%D0%B8%D0%B4%201.xml.gz",
      {
        name: "Shop",
        categories: [
          { id: "pcat_1", value: "Обувь" },
          { id: "pcat_2", parentId: "pcat_1", value: "Кеды" },
        ],
      }
    )
    await insert("01NOFILE", null, null)
    await insert("01NOCATEGORIES", "https://cdn.example/a/b/feed.xml.gz?v=1", {
      name: "Shop",
    })
    await migrate()
  })

  afterAll(async () => {
    await client?.end()
    await dropDatabase({ databaseName, errorIfNonExist: false } as any, credentials)
  })

  it("keeps the feed and assigns it to the Yandex provider", async () => {
    expect(await feed("01OLD")).toMatchObject({
      id: "01OLD",
      title: "Фид",
      file_name: "фид 1",
      is_active: true,
      schedule: 60,
      provider_id: "fd_yandex-feed_default",
      integration_id: null,
    })
  })

  it("takes the file key from the last segment of the stored URL, as it is", async () => {
    expect((await feed("01OLD")).file_key).toBe("1-%D1%84%D0%B8%D0%B4%201.xml.gz")
    expect((await feed("01NOCATEGORIES")).file_key).toBe("feed.xml.gz")
    expect((await feed("01NOFILE")).file_key).toBeNull()
  })

  it("keeps the ids of the categories and the other settings", async () => {
    expect((await feed("01OLD")).settings).toEqual({
      name: "Shop",
      categories: ["pcat_1", "pcat_2"],
    })
    expect((await feed("01NOCATEGORIES")).settings).toEqual({ name: "Shop" })
    expect((await feed("01NOFILE")).settings).toBeNull()
  })

  it("leaves file_path for a return to 0.4.0", async () => {
    expect((await feed("01OLD")).file_path).toBe(
      "http://localhost:9000/static/1-%D1%84%D0%B8%D0%B4%201.xml.gz"
    )
  })

  it("gives the categories back to 0.4.0 with their names when it is rolled back", async () => {
    await client.query(
      `create table "product_category" (id text, name text, parent_category_id text)`
    )
    await client.query(
      `insert into "product_category" values ('pcat_1', 'Обувь', null), ('pcat_2', 'Кеды ', 'pcat_1')`
    )
    await client.query(
      `update "feed" set settings = jsonb_set(settings, '{categories}', '["pcat_1", "pcat_2", "pcat_gone"]') where id = '01OLD'`
    )

    await rollback()

    const old = await feed("01OLD")
    expect(old.settings).toEqual({
      name: "Shop",
      categories: [
        { id: "pcat_1", value: "Обувь" },
        { id: "pcat_2", parentId: "pcat_1", value: "Кеды" },
        { id: "pcat_gone", value: "pcat_gone" },
      ],
    })
    expect(old).not.toHaveProperty("provider_id")
    expect((await feed("01NOCATEGORIES")).settings).toEqual({ name: "Shop" })
  })
})
