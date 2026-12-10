import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261210081317 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "retailcrm_feed" ("id" text not null, "title" text not null, "file_name" text not null, "file_key" text null, "is_active" boolean not null default false, "schedule" integer not null default 30, "settings" jsonb null, "last_export_at" timestamptz null, "last_error" text null, "last_error_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "retailcrm_feed_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_retailcrm_feed_deleted_at" ON "retailcrm_feed" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "retailcrm_feed" cascade;`);
  }

}
