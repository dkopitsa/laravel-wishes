use laravel::db::seeder;
use laravel::model::create;
use laravel::numeric::Decimal;

use crate::models::{User, Wishlist};

/// Демо-данные для ручной проверки: два пользователя со списками. Пароль у обоих — `password`.
#[seeder(default, without_events)]
pub async fn database() -> laravel::Result<()> {
    let anna = create!(User {
        name: "Анна",
        email: "anna@example.com",
        password: "password",
    })
    .await?;

    let boris = create!(User {
        name: "Борис",
        email: "boris@example.com",
        password: "password",
    })
    .await?;

    let birthday = create!(Wishlist {
        user: &anna,
        title: "День рождения",
        description: "Праздную в следующую субботу. Буду рада любому подарку из списка!",
        currency: "RUB",
        share_token: laravel::str::random(32),
    })
    .await?;

    create!([
        birthday.gifts() {
            title: "Беспроводные наушники",
            description: "С шумоподавлением, белые.",
            price: Decimal::from(9_990),
            link: "https://example.com/headphones",
        },
        birthday.gifts() {
            title: "Книга: «Мастер и Маргарита»",
            price: Decimal::from(650),
        },
        birthday.gifts() {
            title: "Кружка с котом",
            price: Decimal::from(890),
        },
        birthday.gifts() {
            title: "Сертификат в спа",
            description: "На массаж или сауну — выбирайте на вкус.",
        },
    ])
    .await?;

    let new_year = create!(Wishlist {
        user: &boris,
        title: "Новый год",
        description: "Собираемся всей компанией 31 декабря.",
        currency: "RUB",
        share_token: laravel::str::random(32),
    })
    .await?;

    create!([
        new_year.gifts() {
            title: "Термокружка",
            price: Decimal::from(1_500),
            link: "https://example.com/mug",
        },
        new_year.gifts() {
            title: "Настольная игра «Кодовые имена»",
            price: Decimal::from(2_490),
        },
    ])
    .await?;

    Ok(())
}
