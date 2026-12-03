# Бюро желаний

Сервис списков желаний на Laravel Rust, React и PostgreSQL. Владелец создаёт список, добавляет подарки и отправляет друзьям ссылку из раздела «Управление списком». Друзья входят в аккаунт и бронируют подарки. Статусы видны только участникам, открывшим чужой список.

## Локальный запуск

Понадобятся PostgreSQL, Rust 1.99+ и Node.js 22.18+ с npm. Приложение уже создано командой `laravel new --rust wishlist`. Все команды ниже запускаются из каталога приложения.

```bash
cd wishlist
cp .env.example .env
```

Создайте роль и базу от имени администратора PostgreSQL. Команда запросит новый пароль роли.

```bash
createuser --pwprompt wishlist
createdb --owner=wishlist wishlist
```

Впишите в `.env` значение `DATABASE_URL=postgres://wishlist:PASSWORD@127.0.0.1:5432/wishlist`. Зарезервированные символы пароля в URL нужно кодировать. Укажите адрес приложения в `APP_URL` (локально по умолчанию http://localhost:8000).

```bash
cargo run -- key:generate
cargo run -- migrate
npm ci
npm run build
cargo run -- serve
```

Откройте http://localhost:8000. При разработке можно запустить `npm run dev` после миграций. Для развёртывания задайте `APP_ENV=production`, `APP_DEBUG=false`, внешний HTTPS-адрес в `APP_URL` и `SESSION_SECURE_COOKIE=true`. На reverse proxy отключите буферизацию для маршрута SSE `/lists/{id}/events`. Ключ приложения должен сохраняться между перезапусками.

## Проверки

Для тестов создайте отдельную БД. Скопируйте `.env` в `.env.testing` и замените в копии `DATABASE_URL` на адрес тестовой базы. Тестовый раннер применяет миграции и обновляет схему.

```bash
cargo test
npm run types:check
npm run build
```

HTTP-сценарий проверяет регистрацию и вход, права владельца, валидацию, повторные запросы и гонку между двумя участниками. Он создаёт три аккаунта за запуск. Поднимите экземпляр приложения на тестовой БД, например во втором терминале.

```bash
DATABASE_URL='postgres://wishlist:PASSWORD@127.0.0.1/wishlist_test' cargo run -- migrate
DATABASE_URL='postgres://wishlist:PASSWORD@127.0.0.1/wishlist_test' cargo run -- serve --port=8010
```

Запустите тест с Python 3 и библиотекой requests:

```bash
TEST_URL=http://localhost:8010 python3 tests/http_scenarios.py
```

Архитектурные решения и ограничения описаны в [TRADEOFFS.md](wishlist/TRADEOFFS.md).

Браузерный сценарий открывает две изолированные сессии, проверяет мобильную ширину и появление подарка у друга по SSE. Установите Python-пакет Playwright и Chromium командой `python3 -m playwright install chromium`, затем выполните `TEST_URL=http://localhost:8010 python3 tests/browser_scenario.py`. Для системного Chrome укажите путь через `CHROME_BIN`.


--- Astra medium
total=62 046 input=49 699 (+ 1 545 856 cached) output=12 347 (reasoning 715)