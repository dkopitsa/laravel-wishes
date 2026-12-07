use laravel::model::{BelongsTo, Faker, HasOne, IntoCreate, create, factory, model};
use laravel::numeric::Decimal;
use laravel::time::Timestamp;

use crate::models::{Reservation, Wishlist};

#[model]
pub struct Gift {
    pub id: u64,
    pub wishlist_id: u64,
    pub title: String,
    pub description: Option<String>,
    pub price: Option<Decimal>,
    #[default]
    pub currency: String,
    pub url: Option<String>,
    pub image_url: Option<String>,
    #[serde(skip)]
    pub image_path: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub wishlist: BelongsTo<Wishlist>,
    #[has_one]
    pub reservation: HasOne<Option<Reservation>>,
}

#[factory(Gift)]
pub struct GiftFactory;

impl GiftFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Gift> {
        create!(Gift {
            wishlist: Wishlist::factory(),
            title: fake.sentence(),
            description: Some(fake.sentence()),
            price: Some("2990.00".parse::<Decimal>().unwrap()),
            currency: "RUB",
            url: Some("https://example.com/gift".to_string()),
            image_url: None::<String>,
            image_path: None::<String>,
        })
    }
}
