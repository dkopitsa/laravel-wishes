use laravel::auth::{Access, policy};
use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::{Gift, User};

#[model]
pub struct Reservation {
    pub id: u64,
    pub gift_id: u64,
    pub user_id: u64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub gift: BelongsTo<Gift>,
    #[belongs_to]
    pub user: BelongsTo<User>,
}

pub struct ReservationPolicy;

#[policy]
impl ReservationPolicy {
    pub fn delete(user: &User, reservation: &Reservation) -> Access {
        if reservation.user_id == user.id {
            Access::allow()
        } else {
            Access::deny("Вы можете отменить только собственное бронирование.")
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
