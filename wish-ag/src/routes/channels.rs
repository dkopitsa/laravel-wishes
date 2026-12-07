use laravel::broadcast::Channels;
use laravel::prelude::*;

use crate::models::{User, Wishlist};

pub fn routes(channel: &mut Channels) {
    channel.private("wishlists.{share_token}.reservations", wishlist_reservations);
}

async fn wishlist_reservations(
    Params(share_token): Params<String>,
    Authenticated(user): Authenticated<User>,
) -> laravel::Result<bool> {
    let Some(wishlist) = Wishlist::first_where(Wishlist::share_token.eq(share_token)).await? else {
        return Ok(false);
    };

    // Never allow the wishlist owner to subscribe to reservation updates.
    Ok(!wishlist.is_owned_by(&user))
}
