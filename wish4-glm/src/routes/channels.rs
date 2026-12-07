use laravel::auth::Auth;
use laravel::broadcast::Channels;
use laravel::prelude::*;

use crate::models::{User, Wishlist};

pub fn routes(channel: &mut Channels) {
    channel.private("wishlists.{share}", wishlist);
    channel.private("wishlists.{share}.reservations", reservations);
}

/// Изменения содержания списка получает каждый, кто знает ссылку, включая гостей.
async fn wishlist(Params(share): Params<String>, _user: Auth<User>) -> laravel::Result<bool> {
    Ok(Wishlist::find_shared(&share).await?.is_some())
}

/// Изменения броней получают все, кроме владельца списка: он не должен узнать, что ему дарят.
async fn reservations(Params(share): Params<String>, user: Auth<User>) -> laravel::Result<bool> {
    let Some(wishlist) = Wishlist::find_shared(&share).await? else {
        return Ok(false);
    };

    let viewer = user.user().await?;

    Ok(!wishlist.is_owned_by(viewer.as_ref()))
}
