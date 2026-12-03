# Вишлист

Веб-приложение на Laravel Rust и PostgreSQL. Владелец создаёт списки и делится ссылкой. Гости могут открыть список по ссылке, а участники с аккаунтом могут взять свободный подарок и отменить свою бронь. Изменения открытой страницы приходят автоматически.

## Локальный запуск

Нужны Rust 1.99 или новее и PostgreSQL. В примере ниже PostgreSQL запускается через Docker Compose. Для своего сервера создайте базу и укажите её адрес в `DATABASE_URL`.

```bash
docker compose up -d --wait postgres
cp .env.example .env
cargo run --locked -- key:generate
cargo run --locked -- migrate
cargo run --locked
```

Откройте [http://127.0.0.1:8000](http://127.0.0.1:8000). Если установлен Laravel CLI, те же команды доступны как `laravel key:generate`, `laravel migrate` и `laravel serve`. Фронтенд отдаётся из `public/` и готов к запуску сразу после сборки Rust.

Цена вводится в рублях. Для изображения укажите прямой HTTPS-адрес. Список открывается по кнопке «Поделиться». Проверьте бронирование из второго профиля браузера или из приватного окна с другим аккаунтом.

## Проверки

```bash
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
```

При наличии бинарников PostgreSQL и Python 3 можно отдельно проверить ограничения БД, видимость бронирований и повторы запросов. Команда использует временный кластер PostgreSQL в однопользовательском режиме.

```bash
python3 tests/check_sql.py
```

Для сквозного теста с двумя конкурентными HTTP-запросами подготовьте отдельную тестовую базу. Тест создаёт случайные аккаунты и пишет данные в указанную базу.

```bash
docker compose exec -T postgres createdb -U wishlist wishlist_test
export WISHLIST_TEST_DATABASE_URL=postgres://wishlist:wishlist@127.0.0.1:5432/wishlist_test
DATABASE_URL="$WISHLIST_TEST_DATABASE_URL" cargo run --locked -- migrate
cargo test --locked --test http -- --ignored
```

## Развёртывание

Соберите релиз через `cargo build --locked --release`. Выполните `./target/release/wishlist migrate --force` перед запуском. Рабочий каталог процесса должен содержать `public/`. Задайте `APP_ENV=production`, `APP_DEBUG=false`, отдельный `APP_KEY`, HTTPS-адрес в `APP_URL` и параметры PostgreSQL. Сохраните `SESSION_DRIVER=database` и `CACHE_STORE=database`. Сессии и приложение используют одну базу и таблицу `sessions`.

Прокси должен передавать `/api/live` и `/api/live/*` без буферизации и поддерживать длительные HTTP-ответы. Если используется прокси, настройте его доверенные адреса в Laravel для корректного ограничения запросов по IP. [Документация Laravel Rust по развёртыванию](https://laravel.com/rust/docs/deployment)

[Решения и компромиссы](TRADEOFFS.md)
