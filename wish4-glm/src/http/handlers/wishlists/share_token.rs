use laravel::prelude::*;

use crate::http::handlers::wishlists;
use crate::models::{User, Wishlist, WishlistPolicy};
use crate::support::Toast;

/// Выпускает новую ссылку на список. Старая перестаёт открывать список и получать обновления, а
/// страницы, открытые по ней, возвращают пользователей на главную.
pub async fn update(Authenticated(user): Authenticated<User>, mut wishlist: Wishlist) -> laravel::Result<Redirect> {
    user.authorize(WishlistPolicy::update, &wishlist).await?;

    wishlist.regenerate_share_token().await?;

    Ok(redirect!(wishlists::show, &wishlist)
        .with("toast", Toast::success("Ссылка обновлена: прежняя больше не работает.")))
}
