import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261112064851EventLogSourceTranslations extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "gorgo_event_log_source" add column if not exists "translations" jsonb not null default '{}', add column if not exists "package_name" text null, add column if not exists "package_version" text null, add column if not exists "hash" text null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "gorgo_event_log_source" drop column if exists "translations", drop column if exists "package_name", drop column if exists "package_version", drop column if exists "hash";`);
  }

}
