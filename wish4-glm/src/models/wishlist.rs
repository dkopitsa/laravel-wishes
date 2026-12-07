use laravel::auth::{Access, policy};
use laravel::model::{BelongsTo, Faker, HasMany, IntoCreate, create, factory, model, update};
use laravel::time::Timestamp;

use crate::models::{Gift, User};

#[model]
pub struct Wishlist {
    pub id: i64,
    pub user_id: i64,
    pub title: String,
    pub description: Option<String>,
    #[default]
    pub currency: String,
    pub share_token: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub user: BelongsTo<User>,
    #[has_many]
    pub gifts: HasMany<Gift>,
}

impl Wishlist {
    pub fn is_owned_by(&self, user: Option<&User>) -> bool {
        user.is_some_and(|user| user.id == self.user_id)
    }

    pub async fn find_shared(token: &str) -> laravel::Result<Option<Self>> {
        Self::first_where(Self::share_token.eq(token)).await
    }

    pub async fn regenerate_share_token(&mut self) -> laravel::Result<()> {
        update!(self {
            share_token: laravel::str::random(32)
        })
        .await
    }
}

pub struct WishlistPolicy;

#[policy]
impl WishlistPolicy {
    pub fn view(user: &User, wishlist: &Wishlist) -> Access {
        Self::owned(user, wishlist)
    }

    pub fn update(user: &User, wishlist: &Wishlist) -> Access {
        Self::owned(user, wishlist)
    }

    pub fn delete(user: &User, wishlist: &Wishlist) -> Access {
        Self::owned(user, wishlist)
    }
}

impl WishlistPolicy {
    // Чужой список неотличим от несуществующего, чтобы по порядковым id нельзя было найти чужие...
    fn owned(user: &User, wishlist: &Wishlist) -> Access {
        if user.id == wishlist.user_id {
            Access::allow()
        } else {
            Access::deny_as_not_found()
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
            share_token: laravel::str::random(32),
        })
    }
}
