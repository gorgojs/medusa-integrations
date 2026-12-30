<p align="center">
  <a href="https://docs.gorgojs.ru/medusa-integrations/retailcrm-icml-feed">
    <img alt="Логотип Medusa-RetailCRM" src="https://raw.githubusercontent.com/gorgojs/medusa-integrations/refs/heads/main/assets/retailcrm-medusa-logo.svg" width="270">
  </a>
</p>

<h1 align="center">
Генератор ICML-фида RetailCRM для Medusa
</h1>

<p align="center">
  <a href="https://docs.gorgojs.ru/medusa-integrations/retailcrm-icml-feed">Документация</a> |
  <a href="https://gorgojs.ru/medusa/plugins/gorgo-medusa-feed-retailcrm">Каталог</a>
  <br/>
  Провайдер модуля фидов, который выгружает каталог канала продаж в файл <a href="https://docs.retailcrm.ru/developers/modules/icml/">ICML</a>, а RetailCRM загружает из него товары.
  <br/>
  <a href="https://github.com/gorgojs/medusa-integrations/blob/HEAD/packages/providers/feed-retailcrm/README.md">Read README in English ↗</a>
</p>

<br/>

<p align="center">
  <a href="https://medusajs.com">
    <img src="https://img.shields.io/badge/Medusa-^2.23.0-blue?logo=medusa" alt="Medusa" />
  </a>
  <a href="https://github.com/gorgojs/medusa-integrations/actions/workflows/update-medusa-version.yml">
    <img src="https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/gorgojs/medusa-integrations/main/.badges/medusa-feed-retailcrm.json&label=%D0%9F%D1%80%D0%BE%D1%82%D0%B5%D1%81%D1%82%D0%B8%D1%80%D0%BE%D0%B2%D0%B0%D0%BD%D0%BE%20%D1%81%20Medusa&logo=checkmarx" alt="Medusa" />
  </a>
  <a href="https://www.npmjs.com/package/@gorgo/medusa-feed-retailcrm">
    <img src="https://img.shields.io/npm/v/@gorgo/medusa-feed-retailcrm.svg?logo=npm&label=npm" alt="npm version" />
  </a>
</p>

<p align="center">
  <a href="https://t.me/gorgojs_chat">
    <img src="https://img.shields.io/badge/Telegram-Чат_поддержки-0088cc?logo=telegram&style=social" alt="Чат поддержки в Telegram" />
  </a>
</p>

<p align="center">
  <a href="https://t.me/medusajs_chat">
    <img src="https://img.shields.io/badge/Telegram-Чат_dev--сообщества_Medusa.js-0088cc?logo=telegram&style=social" alt="Чат сообщества разработчиков Medusa.js в Telegram" />
  </a>
</p>

## Возможности плагина

- **Файл каталога ICML:** Каждому варианту товара соответствует одно торговое предложение с ценой, остатком, изображениями, опциями, артикулом, штрих-кодом, весом и габаритами.
- **Заказы связаны с предложениями:** ID предложения совпадает с ID варианта. Если позиция заказа приходит в RetailCRM с ID варианта в качестве внешнего ID предложения, она привязывается к предложению из фида.
- **Один канал продаж на фид:** Фид выгружает товары одного канала продаж, с ценами в выбранной валюте и остатками, доступными этому каналу.
- **Значения, которые принимает RetailCRM:** Плагин обрезает текст до пределов длины RetailCRM и не пишет значения в формате, который RetailCRM отклонит, записывая каждый такой случай в лог.
- **Большие каталоги:** Плагин читает каталог порциями по 100 товаров и пишет файл потоком в File Module, поэтому никогда не держит в памяти все товары или весь файл.
- **Генерация по расписанию и вручную:** Плагин заново генерирует каждый фид со своим интервалом, от 10 минут до суток, и по кнопке **Запустить сейчас**.
- **Хук для предложений:** Хук воркфлоу `setItems` модуля фидов позволяет проекту изменить предложения перед записью, например добавить производителя или ставку НДС.
- **Интерфейс в Medusa Admin:** Создавайте и настраивайте фиды в разделе **Настройки → Фиды** или храните настройки фида вместе с другими интеграциями в [модуле интеграций](https://docs.gorgojs.ru/medusa-modules/integration).

## Что такое ICML

[RetailCRM](https://www.retailcrm.ru/) загружает каталог магазина из файла в формате [ICML](https://docs.retailcrm.ru/developers/modules/icml/). Этой CRM для интернет-магазинов пользуются в России и СНГ, а за их пределами она продаётся под названием Simla.com. ICML расширяет формат YML данными, которые нужны CRM, например ID и XML ID товаров и остатками предложений, и описывает каталоги, где у товара несколько торговых предложений, по одному на SKU. Отдельного элемента для товара в файле нет, и торговые предложения с одинаковым `productId` RetailCRM объединяет в один товар.

## 💬  Поддержка и сообщество

Есть вопросы по плагину или идеи? Пишите в чат поддержки в Telegram – [@gorgojs_chat](https://t.me/gorgojs_chat)

Общайтесь с другими разработчиками Medusa в Telegram – [@medusajs_chat](https://t.me/medusajs_chat)

Как мы тестируем, обновляем и исправляем плагин, читайте на странице [Сопровождение](https://docs.gorgojs.ru/resources/maintenance).

## Требования

- Medusa сервер v2.23.0 или новее
- Node.js v22.23.4, v24.22.1, v26.12.1 или новее

## Установка

```bash
yarn add @gorgo/medusa-feed @gorgo/medusa-feed-retailcrm
# или
npm install @gorgo/medusa-feed @gorgo/medusa-feed-retailcrm
```

## Подключение

Плагин работает на [модуле фидов](https://www.npmjs.com/package/@gorgo/medusa-feed). Зарегистрируйте в `medusa-config.ts` модуль с провайдером RetailCRM и сам плагин:

```ts
module.exports = defineConfig({
  plugins: [
    {
      resolve: "@gorgo/medusa-feed",
      options: {
        providers: [
          {
            resolve: "@gorgo/medusa-feed-retailcrm/providers/feed-retailcrm",
            id: "default",
            options: {},
          },
        ],
      },
    },
    {
      resolve: "@gorgo/medusa-feed-retailcrm",
      options: {},
    },
  ],
})
```

У плагина нет опций, и переменные окружения ему не нужны. Файлы фидов он записывает через File Module Medusa, который Medusa сама подключает с локальным провайдером файлов, если его нет в конфигурации. В продакшене подключите провайдер файлов, которым вы пользуетесь, например S3.

Затем примените миграции командой `npx medusa db:migrate`, перезапустите сервер и создайте фид в Medusa Admin в разделе **Настройки → Фиды**. Выберите в настройках фида канал продаж и валюту, затем измените фид и включите переключатель **Активен**, потому что новый фид неактивен и не генерируется по расписанию. После первой генерации укажите ссылку на фид в RetailCRM на вкладке **Каталог** в настройках магазина, как описано в статье RetailCRM [Загрузка каталога](https://docs.retailcrm.ru/users/administration/stores/store-settings/catalogue-uploading/).

Чтобы настраивать фид в разделе **Настройки → Интеграции**, подключите его по [инструкции модуля фидов](https://github.com/gorgojs/medusa-integrations/blob/HEAD/packages/modules/feed/README.md#set-up-a-feed-in-the-integration-module).

## Документация

Полное руководство по установке, настройке и использованию плагина доступно на [сайте документации Gorgo](https://docs.gorgojs.ru/medusa-integrations/retailcrm-icml-feed).

## Лицензия

Распространяется на условиях [лицензии MIT](LICENSE).
