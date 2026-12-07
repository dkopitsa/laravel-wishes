use laravel::auth::{Access, policy};
use laravel::model::{BelongsTo, Faker, HasMany, IntoCreate, create, factory, model};
use laravel::str;
use laravel::time::Timestamp;
use laravel::time::civil::Date;

use crate::models::{Gift, User};

#[model]
pub struct Wishlist {
    pub id: u64,
    pub user_id: u64,
    pub title: String,
    pub description: Option<String>,
    pub event_date: Option<Date>,
    pub share_token: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub user: BelongsTo<User>,
    #[has_many]
    pub gifts: HasMany<Gift>,
}

impl Wishlist {
    pub fn generate_share_token() -> String {
        str::random(24)
    }

    pub fn is_owned_by(&self, user: &User) -> bool {
        self.user_id == user.id
    }
}

pub struct WishlistPolicy;

#[policy]
impl WishlistPolicy {
    pub fn update(user: &User, wishlist: &Wishlist) -> Access {
        if wishlist.is_owned_by(user) {
            Access::allow()
        } else {
            Access::deny("Только владелец может редактировать этот список желаний.")
        }
    }

    pub fn delete(user: &User, wishlist: &Wishlist) -> Access {
        if wishlist.is_owned_by(user) {
            Access::allow()
        } else {
            Access::deny("Только владелец может удалить этот список желаний.")
        }
    }

    pub fn manage_gifts(user: &User, wishlist: &Wishlist) -> Access {
        if wishlist.is_owned_by(user) {
            Access::allow()
        } else {
            Access::deny("Только владелец может управлять подарками в этом списке.")
        }
    }

    pub fn reserve(user: &User, wishlist: &Wishlist) -> Access {
        if !wishlist.is_owned_by(user) {
            Access::allow()
        } else {
            Access::deny("Нельзя бронировать подарки из собственного списка желаний.")
        }
    }
}

#[factory(Wishlist)]
pub struct WishlistFactory;

impl WishlistFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Wishlist> {
        create!(Wishlist {
            user: User::factory(),
            title: fake.sentence(),
            description: Some(fake.sentence()),
            event_date: None::<Date>,
            share_token: Wishlist::generate_share_token(),
        })
    }
}
