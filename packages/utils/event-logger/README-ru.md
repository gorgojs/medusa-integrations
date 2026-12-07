<h1 align="center">
Gorgo Event Logger
</h1>

<p align="center">
  <a href="https://docs.gorgojs.ru/medusa-modules/event-log/event-logger">Документация</a>
  <br/>
  Логгер журнала событий Gorgo для плагинов, интеграций и кода магазина на Medusa. У него нет зависимостей, а без модуля журнала событий он пишет только в вывод сервера.
  <br/>
  <a href="https://github.com/gorgojs/medusa-integrations/blob/HEAD/packages/utils/event-logger/README.md">Read README in English ↗</a>
</p>

<br/>

## Что он делает

`@gorgo/event-logger` даёт вашему коду логгер для [модуля журнала событий](https://docs.gorgojs.ru/medusa-modules/event-log). У каждого события есть имя из вашего каталога, уровень и атрибуты. Модуль маскирует секреты, ставит событие в очередь и отправляет его в хранилища, а панель администратора Medusa показывает его на странице **Настройки → Журнал событий**, на странице заказа и на странице интеграции.

Если модуль журнала событий не установлен, логгер выводит те же строки в логгер Medusa, поэтому плагин может зависеть от этого пакета и не требовать модуль.

## Установка

```bash
yarn add @gorgo/event-logger
# или
npm install @gorgo/event-logger
```

## Использование

Объявите события, которые пишет источник, получите логгер из контейнера и запишите их:

```ts
import { defineEvents, getEventLogger } from "@gorgo/event-logger"

const acmeEvents = defineEvents({
  "sync.finished": {
    label: "acme.eventLog.syncFinished.label",
    message: "acme.eventLog.syncFinished.message",
    attributes: {
      synced: { type: "count" },
      failed: { type: "count", facet: true },
    },
  },
})

const log = getEventLogger(container, { plugin: "@acme/medusa-acme", label: "Acme", events: acmeEvents })

await log.event("sync.finished", { synced: 120, failed: 0 })
await log.warn("API Acme ответил медленно", { attributes: { ms: 4200 } })
```

Источник говорит, кто записал событие:

- `{ integration: "<identifier>" }` для провайдера [Модуля интеграций](https://docs.gorgojs.ru/medusa-modules/integration);
- `{ plugin: "<package name>" }` для любого другого плагина;
- `{ app: true }` для кода вашего магазина или `{ app: "orders" }` для одной его части.

Логгер также объединяет события одного обмена или задачи в запуск через `group` или через `startRun` и `finishRun`, а `with` возвращает логгер, который добавляет одни и те же атрибуты к каждому событию. Запись никогда не бросает ошибок и не ждёт сети.

## Документация

- [Логгер событий](https://docs.gorgojs.ru/medusa-modules/event-log/event-logger) – все функции и параметры пакета.
- [Запись событий в журнал](https://docs.gorgojs.ru/medusa-modules/event-log/write-events) – как писать события из плагинов, воркфлоу, роутов и провайдеров.
- [Каталог событий](https://docs.gorgojs.ru/medusa-modules/event-log/event-catalog) – как объявить события источника и их атрибуты.

## Лицензия

[MIT](./LICENSE).
