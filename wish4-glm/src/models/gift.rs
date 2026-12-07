use laravel::model::{BelongsTo, Faker, HasOne, IntoCreate, create, factory, model};
use laravel::numeric::Decimal;
use laravel::time::Timestamp;

use crate::models::{Reservation, Wishlist};

#[model]
pub struct Gift {
    pub id: i64,
    pub wishlist_id: i64,
    pub title: String,
    pub description: Option<String>,
    pub price: Option<Decimal>,
    pub link: Option<String>,
    pub image_path: Option<String>,
    pub image_url: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub wishlist: BelongsTo<Wishlist>,
    #[has_one]
    pub reservation: HasOne<Option<Reservation>>,
}

impl Gift {
    /// ID пользователя, забронировавшего подарок. Читается только из загруженной связи `reservation`.
    pub fn reserved_by(&self) -> Option<i64> {
        self.reservation
            .try_loaded()
            .and_then(|reservation| reservation.as_ref())
            .map(|reservation| reservation.user_id)
    }
}

#[factory(Gift)]
pub struct GiftFactory;

impl GiftFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Gift> {
        create!(Gift {
            wishlist: Wishlist::factory(),
            title: fake.sentence(),
            description: fake.boolean(50).then(|| fake.paragraph()),
            price: fake.boolean(50).then(|| fake.decimal(1..=999, 2)),
        })
    }

    pub fn titled(self, title: impl Into<String>) -> Self {
        let title = title.into();

        self.state(move |gift, _| gift.title(&title))
    }
}
