use laravel::auth::Auth;
use laravel::inertia::Page;

use crate::http::handlers::wishlists;
use crate::models::{User, Wishlist};

/// Список по публичной ссылке. Доступ имеет каждый, кто знает ссылку; войти нужно только для брони.
pub async fn show(auth: Auth<User>, wishlist: Wishlist) -> laravel::Result<Page> {
    let viewer = auth.user().await?;

    wishlists::page(wishlist, viewer.as_ref()).await
}
