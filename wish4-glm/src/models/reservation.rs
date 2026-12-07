use laravel::auth::{Access, policy};
use laravel::db;
use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::{Gift, User, Wishlist};

#[model]
pub struct Reservation {
    pub id: i64,
    pub gift_id: i64,
    pub user_id: i64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub gift: BelongsTo<Gift>,
    #[belongs_to]
    pub user: BelongsTo<User>,
}

impl Reservation {
    /// Бронирует подарок за пользователем и сообщает, создана ли бронь сейчас. Одна бронь на
    /// подарок гарантирована уникальным индексом `reservations_gift_id_unique`, поэтому исход
    /// гонки решает база, а не «проверить, потом вставить». Повторный запрос того же пользователя
    /// идемпотентен: потерянный ответ или повторная отправка формы не превращаются в ложный
    /// конфликт, а чужая бронь завершается ошибкой `GiftAlreadyReserved`.
    pub async fn place(gift: &Gift, user: &User) -> laravel::Result<bool> {
        match create!(Reservation { gift, user }).await {
            Ok(_) => Ok(true),
            Err(error) if db::is_unique_violation(&error) => {
                let holder = Reservation::query()
                    .filter(Reservation::gift_id.eq(gift.id))
                    .value(Reservation::user_id)
                    .await?;

                match holder {
                    Some(holder_id) if holder_id == user.id => Ok(false),
                    _ => Err(GiftAlreadyReserved.into()),
                }
            }
            Err(error) => Err(error),
        }
    }

    /// Снимает бронь пользователя с подарка и сообщает, была ли она. Чужую бронь запрос не
    /// затрагивает: условие ограничено записью самого пользователя.
    pub async fn release(gift: &Gift, user: &User) -> laravel::Result<bool> {
        let released = Reservation::query()
            .filter(Reservation::gift_id.eq(gift.id) & Reservation::user_id.eq(user.id))
            .delete()
            .await?;

        Ok(released > 0)
    }
}

/// Подарок забронирован другим пользователем.
#[derive(Debug, thiserror::Error, laravel::errors::Status)]
#[error("Кто-то уже забронировал этот подарок. Обновите список и выберите другой.")]
#[status(409)]
pub struct GiftAlreadyReserved;

pub struct ReservationPolicy;

#[policy]
impl ReservationPolicy {
    pub fn create(user: &User, wishlist: &Wishlist, _gift: &Gift) -> Access {
        if wishlist.is_owned_by(Some(user)) {
            Access::deny("Владелец списка не может бронировать подарки из собственного списка.")
        } else {
            Access::allow()
        }
    }

    pub fn cancel(user: &User, wishlist: &Wishlist) -> Access {
        if wishlist.is_owned_by(Some(user)) {
            Access::deny("У владельца списка нет броней на подарки из него.")
        } else {
            Access::allow()
        }
    }
}

#[factory(Reservation)]
pub struct ReservationFactory;

impl ReservationFactory {
    fn definition(_fake: &mut Faker) -> impl IntoCreate<Reservation> {
        create!(Reservation {
            gift: Gift::factory(),
            user: User::factory(),
        })
    }
}
