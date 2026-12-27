# Meetup v4

Telegram-бот для анонсов велозаездов и мини-приложение (React) для выбора точек на
карте и настроек сообществ. Один бот обслуживает несколько независимых сообществ:
каждый канал со своей привязанной группой-дискуссией и своими настройками/ключами.

## Структура

- `server/` — бот (Telegraf 4.16), HTTP API (Express 5), MongoDB (Mongoose 9).
- `client/` — мини-приложение Telegram (React 19 + Vite + TypeScript): выбор точки
  на карте и настройки сообщества. Собирается в `client/dist` и раздаётся сервером
  по пути `/mini-app/`.
- `docs/SPEC.md` — техническое задание (роли, сущности, сценарии, API).
- `docs/CHANNELS.md` — инструкция для владельцев новых каналов (ключи, Referer,
  grace-период, лимиты).
- `tasks.md` — журнал версий (начиная с v4.0.0).

## Требования

- Node.js 26 LTS
- npm
- MongoDB

## Запуск сервера

```bash
cd server
npm install
# заполнить server/.env (переменные описаны в самом файле)
npm run dev
```

Если с хоста не открывается `api.telegram.org`, заполни `PROXY` в `server/.env`:
поддерживаются форматы `host:port:login:password`, `host:port` и полный URL
(`http://...`). Прокси используется для запросов к Telegram Bot API.

## Запуск мини-приложения

```bash
cd client
npm install
npm run dev      # Vite; /api проксируется на http://127.0.0.1:3000
npm run build    # собирает client/dist; сервер раздаёт его по /mini-app/
```

В продакшене достаточно собрать клиент и запустить сервер: Express раздаёт
`client/dist` по пути `/mini-app/` (SPA-роутинг для `/mini-app/settings`).

Проверки:

```bash
cd server
npm run typecheck
npm run lint
npm test
npm run build

cd ../client
npm run typecheck
npm run lint
npm run build
```
