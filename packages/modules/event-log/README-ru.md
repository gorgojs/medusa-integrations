<h1 align="center">
Журнал событий Gorgo для Medusa
</h1>

<p align="center">
  Журнал того, что сделали плагины — обмены, загрузки, вебхуки и ошибки — в Medusa Admin.
  <br/>
  <a href="https://github.com/gorgojs/medusa-integrations/blob/HEAD/packages/modules/event-log/README.md">Read README in English ↗</a>
</p>

<br/>

## Что делает

Плагины и ваш код пишут именованные события через `getEventLogger` из `@gorgo/event-logger`, пакета
без зависимостей. `@gorgo/medusa-event-log` маскирует их, ставит в очередь и отправляет в
хранилища из конфига. В Admin появляется **Settings → Журнал событий**: таблица с фильтрами, карточка события,
все события одного запуска и блок «Куда пишется журнал». На странице заказа появляется история
заказа: его события и события его корзины, платёжных сессий, платежей, отгрузок и возвратов, кто бы
их ни записал.

Писатель связывает событие с заказом тем ключом, который знает: `order_id`, `cart_id`,
`payment_session_id`, `payment_id` (платёж Medusa), `fulfillment_id`, `return_id` или `order_ids`,
список заказов, через которые прошла пачка. Связи заказа журнал находит при чтении, поэтому
платёжный провайдер, который знает только платёжную сессию, тоже виден на странице заказа.

Без этого плагина плагины пишут в вывод сервера, как раньше.

## Установка

```bash
yarn add @gorgo/medusa-event-log
```

```ts
// medusa-config.ts
module.exports = defineConfig({
  plugins: [
    {
      resolve: "@gorgo/medusa-event-log",
      options: {
        providers: [
          {
            resolve: "@gorgo/medusa-event-log/providers/event-log-victorialogs",
            id: "vl",
            options: { url: process.env.VICTORIALOGS_URL },
          },
        ],
      },
    },
  ],
})
```

## Хранилища

| Провайдер | Запись | Чтение в Admin | Для чего |
|---|---|---|---|
| `event-log-victorialogs` | OTLP в ваш VictoriaLogs (`url`, `headers`) | да | своё хранилище |
| `event-log-local` | память процесса (`max_events`, по умолчанию 5000) | да | разработка и тесты |

Каждое событие уходит во все хранилища. Если читаемых несколько, то, что открывает Admin, отмечается
`is_default: true`.

## Запись событий из своего кода

```bash
yarn add @gorgo/event-logger
```

```ts
import { defineEvents, getEventLogger } from "@gorgo/event-logger"

const acmeEvents = defineEvents({
  "sync.finished": {
    label: "acme.journal.syncFinished",
    attributes: { synced: { type: "count" }, failed: { type: "count", facet: true } },
  },
})

const log = getEventLogger(container, { plugin: "@acme/medusa-acme", label: "Acme", events: acmeEvents })
await log.event("sync.finished", { synced: 120, failed: 0 })
```

Источник говорит, кто записал событие, и по нему фильтрует Admin:

- `{ integration: "<identifier>" }` для пакета с дескриптором интеграции, из любого места пакета;
- `{ plugin: "<имя пакета>" }` для любого другого плагина;
- `{ app: true }` для кода магазина или `{ app: "crm" }` для одной его части.

`log.with({ ... })` возвращает тот же писатель, который добавляет эти атрибуты к каждому событию.

Писатель регистрирует словарь источника, когда его создают. Если пакет создаёт писателя поздно,
например при первом платеже, объявите словарь при загрузке пакета. Тогда Админка и хранилища знают
источник раньше, чем в него что-то записано:

```ts
import { registerEventSource } from "@gorgo/event-logger"

registerEventSource({ plugin: "@acme/medusa-acme", label: "Acme", events: acmeEvents, translations })
```

Контейнер не нужен, исключений не бросает. Интеграции это не нужно: модуль интеграций объявляет
`events` и `translations` каждого дескриптора при запуске Medusa.

## Какие уровни хранятся

Журнал хранит `info`, `warn` и `error`. Строки `debug` до него доходят и отбрасываются, пока вы не
включите их для одного источника на время поиска проблемы:

```ts
options: {
  level: "info",                          // ниже этого не хранится ни от кого
  levels: { "integration:1c": "debug" },  // для источника, поверх `level`
  providers: [/* ... */],
}
```

## В журнал не попадает

Значения под ключами `token`, `secret`, `password`, `api_key`, `authorization`, `signature`,
`license` на любой глубине. Строки обрезаются до 2000 символов, атрибуты до 16 КБ.

## Лицензия

[FSL-1.1-MIT](./LICENSE.md). Пакет можно использовать, менять и распространять для чего угодно,
кроме конкурирующего продукта. Каждая версия через два года после выхода становится MIT.
