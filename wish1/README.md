# Juno

by sol 6.2@high
total=403 659 input=343 242 (+ 17 657 088 cached) output=60 417 (reasoning 19 129)

Веб-приложение на Laravel Rust и PostgreSQL. Владелец создаёт списки и делится ссылкой. Друзья могут смотреть список без аккаунта и бронировать подарки после входа. На открытой странице изменения появляются автоматически.

## Локальный запуск

Понадобятся Rust 1.99 или новее и Docker с Compose. Вместо контейнера можно использовать существующий PostgreSQL, указав его адрес в `DATABASE_URL`. Frontend обслуживает тот же процесс, дополнительная сборка ассетов не нужна. Команда `key:generate` нужна при первом запуске, когда `APP_KEY` пуст.

```bash
[ -f .env ] || cp .env.example .env
docker compose up -d --wait db
cargo run --locked -- key:generate
cargo run --locked -- migrate
cargo run --locked -- serve --host 127.0.0.1 --port 8000
```

Откройте [http://127.0.0.1:8000](http://127.0.0.1:8000). Для проверки бронирования зарегистрируйте второго пользователя в приватном окне и откройте ссылку из меню «Поделиться». PostgreSQL хранит данные в томе Compose `database`.

## Проверки

```bash
cargo fmt --all -- --check
cargo test --locked
node --check resources/app.js
python3 -m unittest discover -s tests -p test_postgres.py -v
```

Тесты Cargo проверяют страницы, сессии, CSRF и валидацию через маршруты Laravel с хранилищем сессий в памяти. Для теста PostgreSQL нужны `pg_config` и серверные утилиты `initdb` и `postgres`. При необходимости укажите их каталог через `WISHLIST_TEST_PG_BIN`. Тест создаёт временный кластер и проверяет схему, запрет самобронирования, уникальность и видимость брони, а также каскадное удаление.

Запустите приложение с отдельной тестовой базой и выполните HTTP-сценарий. Он создаёт тестовые аккаунты, проверяет CSRF, авторизацию, CRUD, повтор запроса, реальную гонку двух клиентов и права подписчиков SSE.

```bash
WISHLIST_TEST_URL=http://127.0.0.1:8000 python3 -m unittest discover -s tests -p test_http.py -v
```

## Развёртывание

Соберите бинарный файл через `cargo build --release --locked` и выполните `target/release/wishlist migrate --force` при выпуске. Задайте через окружение секретный `APP_KEY`, рабочий `DATABASE_URL`, `APP_ENV=production`, `APP_DEBUG=false`, внешний HTTPS-адрес в `APP_URL`, `SESSION_SECURE_COOKIE=true`, `SESSION_DRIVER=database` и `CACHE_STORE=database`. Используйте стандартную таблицу `sessions` в той же базе. Сохраните один `APP_KEY` между перезапусками и на всех экземплярах. Сессии и счётчики ограничений хранятся в PostgreSQL. Для SSE на reverse proxy предусмотрите потоковую передачу без буферизации и HTTP/2 на внешнем соединении. При журналировании запросов ограничьте доступ к записям с путями `/s/…` и `/api/shared/…`, содержащими токен общего доступа.

Архитектурные решения и компромиссы описаны в [TRADEOFFS.md](TRADEOFFS.md).
