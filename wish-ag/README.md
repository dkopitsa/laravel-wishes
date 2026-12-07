# Wishly — Сервис списков желаний

Веб-приложение для создания списков желаний и совместного бронирования подарков в реальном времени с сохранением эффекта сюрприза для владельца списка.

Построено на **Laravel for Rust** (`laravel-rust` 0.2), **Inertia v3 + React 19 + TypeScript + Tailwind CSS v4**, **PostgreSQL** и встроенном WebSocket-сервере **Laravel Reverb**.

## Возможности

- **Пользователи и сессии**: регистрация, вход (с защитой от брутфорса и поддержкой «Запомнить меня»), выход с очисткой истории браузера, персистентные серверные сессии в PostgreSQL.
- **Списки желаний**: создание, редактирование и удаление списков (название, описание, дата события), уникальная криптостойкая ссылка `/w/{share_token}` для шаринга.
- **Подарки**: название, описание, точная цена (`Decimal`, валюты `RUB` / `USD` / `EUR`), ссылка на магазин, изображение по URL или загрузка файла на диск `public` (с автоматической очисткой при замене/удалении).
- **Бронирование с защитой сюрприза**:
  - авторизованный пользователь может забронировать подарок из чужого списка и отменить собственную бронь;
  - один подарок может быть забронирован только одним пользователем (строгая защита от race conditions: транзакция + `SELECT ... FOR UPDATE` + `UNIQUE(gift_id)` в PostgreSQL);
  - повторный запрос того же пользователя идемпотентен; второй конкурирующий пользователь получает понятное уведомление о конфликте (`409 Conflict` для JSON / баннер конфликта и обновление состояния для браузера);
  - владелец списка никогда не видит информацию о бронированиях — данные не запрашиваются и не сериализуются в его ответах, а подписка владельца на приватный WebSocket-канал бронирований отклоняется с `403 Forbidden`.
- **Real-time обновления и отказоустойчивость**:
  - изменения списка и подарков транслируются в публичный канал `wishlists.{share_token}`;
  - изменения бронирований транслируются только в приватный канал `private-wishlists.{share_token}.reservations` (доступен только авторизованным не-владельцам);
  - индикатор статуса соединения, автоматическая досинхронизация после восстановления связи и fallback-поллинг при недоступности WebSocket.

## Требования

- **Rust** 1.99+ (`rustc`, `cargo`)
- **Node.js** 22.18+ и `npm`
- **PostgreSQL** 14+
- **Laravel CLI** (`laravel`, опционально — все команды работают и через `cargo run -- ...`)

## Быстрый старт

### 1. Подготовка базы данных

Создайте базу данных PostgreSQL (и тестовую БД для автотестов):

```bash
createdb wish_ag
createdb wish_ag_test
```

### 2. Настройка окружения

Скопируйте `.env.example` в `.env` (если `.env` ещё не создан) и укажите параметры подключения к PostgreSQL:

```bash
cp .env.example .env
```

Пример ключевых переменных в `.env`:

```ini
APP_NAME=Wishly
APP_URL=http://localhost:8000

DB_CONNECTION=postgres
DATABASE_URL=postgres://postgres@127.0.0.1/wish_ag
# Для локального Unix-сокета с peer-аутентификацией:
# DATABASE_URL=postgres:///wish_ag?host=/var/run/postgresql

BROADCAST_CONNECTION=reverb
REVERB_APP_ID=wishly-app
REVERB_APP_KEY=wishly-key
REVERB_APP_SECRET=wishly-local-secret-change-in-production
REVERB_HOST=localhost
REVERB_PORT=8080
REVERB_SCHEME=http
```

Для изолированного запуска тестов создайте `.env.testing` с указанием `DATABASE_URL` на тестовую БД (например, `wish_ag_test`).

### 3. Установка зависимостей и миграции

```bash
npm install
cargo run -- migrate
```

### 4. Запуск в режиме разработки

Запуск веб-сервера, WebSocket-сервера Reverb, воркера очередей и Vite одной командой:

```bash
npm run dev
# или через Laravel CLI:
laravel dev
```

После запуска приложение будет доступно по адресу **http://localhost:8000**, а WebSocket-сервер Reverb — на **ws://localhost:8080**.

### 5. Продакшн-сборка

```bash
npm run build
cargo build --release
./target/release/wishlist migrate
./target/release/wishlist serve
```

> В отдельной консоли для локального запуска WebSockets поднимите Reverb: `./target/release/wishlist reverb:start` (или настройте внешний Reverb-сервер в переменных `REVERB_*`).

## Тестирование и проверки качества

```bash
# Автоматизированные тесты (auth, wishlists, gifts, reservations, race conditions, broadcasting auth)
cargo test

# Линтер Rust
cargo clippy --all-targets

# Проверка типов, линтер и форматтер фронтенда
npm run types:check
npm run check

# Продакшн-сборка фронтенда
npm run build
```

## Архитектура и принятые решения

Подробный разбор всех архитектурных решений и компромиссов вынесен в отдельный файл [TRADEOFFS.md](TRADEOFFS.md).

## Структура проекта

- `database/migrations/` — миграции PostgreSQL (`users`, `sessions`, `wishlists`, `gifts`, `reservations`).
- `src/models/` — модели `User`, `Wishlist`, `Gift`, `Reservation`, их политики авторизации и фабрики.
- `src/actions/` — атомарные транзакционные операции бронирования и отмены (`FOR UPDATE` + `UNIQUE`).
- `src/events/` — real-time события (`WishlistUpdated`, `ReservationChanged`).
- `src/routes/` — маршруты (`web.rs`, `api.rs`, `channels.rs`).
- `src/http/handlers/` — тонкие ресурсные обработчики (`auth`, `wishlists`, `shared_wishlists`, `gifts`, `reservations`).
- `resources/js/` — Inertia React страницы (`Welcome`, `Auth/*`, `Wishlists/Index`, `Wishlists/Show`), модальные формы и индикатор соединения.
- `tests/` — интеграционные HTTP-тесты ключевых сценариев.
