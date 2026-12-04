import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261110084759EventLogSource extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "gorgo_event_log_source" drop constraint if exists "gorgo_event_log_source_source_unique";`);
    this.addSql(`create table if not exists "gorgo_event_log_source" ("id" text not null, "source" text not null, "label" text null, "catalog" jsonb not null default '{}', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "gorgo_event_log_source_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_gorgo_event_log_source_source_unique" ON "gorgo_event_log_source" ("source") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_gorgo_event_log_source_deleted_at" ON "gorgo_event_log_source" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "gorgo_event_log_source" cascade;`);
  }

}
