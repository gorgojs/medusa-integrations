import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * Turns the `feed` table of `@gorgo/medusa-feed-yandex` 0.4.0 into the module's
 * table. `file_path` stays in the database, so a store can go back to 0.4.0.
 */
export class Migration20261230102521 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "feed" add column if not exists "provider_id" text null, add column if not exists "integration_id" text null, add column if not exists "file_key" text null, add column if not exists "last_error" text null, add column if not exists "last_error_at" timestamptz null, add column if not exists "metadata" jsonb null;`
    )

    // Rows that exist at this point were made by feed-yandex 0.4.0.
    this.addSql(
      `update "feed" set "provider_id" = 'fd_yandex-feed_default' where "provider_id" is null;`
    )
    this.addSql(`alter table if exists "feed" alter column "provider_id" set not null;`)

    // The key is the last segment of the stored URL, still percent-encoded.
    this.addSql(
      `update "feed" set "file_key" = nullif(regexp_replace(regexp_replace("file_path", '[?#].*$', ''), '^.*/', ''), '') where "file_path" is not null and "file_key" is null;`
    )

    // Categories were stored with their names; only the ids stay.
    this.addSql(
      `update "feed" set "settings" = jsonb_set("settings", '{categories}', (select coalesce(jsonb_agg(case when jsonb_typeof(category) = 'object' then category->'id' else category end order by position), '[]'::jsonb) from jsonb_array_elements("settings"->'categories') with ordinality as entry(category, position))) where jsonb_typeof("settings"->'categories') = 'array';`
    )

    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_feed_integration_id_unique" ON "feed" ("integration_id") WHERE integration_id IS NOT NULL AND deleted_at IS NULL;`
    )
  }

  override async down(): Promise<void> {
    // 0.4.0 reads a category as an object with its name.
    this.addSql(
      `do $$ begin
        if to_regclass('product_category') is not null then
          update "feed" set "settings" = jsonb_set("settings", '{categories}', (select coalesce(jsonb_agg(case when jsonb_typeof(entry.category) = 'string' then jsonb_strip_nulls(jsonb_build_object('id', entry.category, 'parentId', pc."parent_category_id", 'value', coalesce(trim(pc."name"), entry.category #>> '{}'))) else entry.category end order by entry.position), '[]'::jsonb) from jsonb_array_elements("settings"->'categories') with ordinality as entry(category, position) left join "product_category" pc on pc."id" = entry.category #>> '{}')) where jsonb_typeof("settings"->'categories') = 'array';
        end if;
      end $$;`
    )
    this.addSql(`drop index if exists "IDX_feed_integration_id_unique";`)
    this.addSql(
      `alter table if exists "feed" drop column if exists "provider_id", drop column if exists "integration_id", drop column if exists "file_key", drop column if exists "last_error", drop column if exists "last_error_at", drop column if exists "metadata";`
    )
  }
}
