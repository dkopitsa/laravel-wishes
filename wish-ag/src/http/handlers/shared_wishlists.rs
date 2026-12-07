use std::collections::HashMap;

use laravel::auth::Auth;
use laravel::inertia::{self, Page, props};
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use serde::Serialize;

use crate::models::{Gift, Reservation, User, Wishlist};

#[derive(Serialize)]
struct WishlistDetail {
    id: u64,
    title: String,
    description: Option<String>,
    event_date: Option<Date>,
    share_token: String,
    share_url: String,
    owner_name: String,
    created_at: Timestamp,
}

#[derive(Serialize)]
struct ReservationView {
    is_reserved: bool,
    is_reserved_by_me: bool,
}

#[derive(Serialize)]
struct GiftView {
    id: u64,
    title: String,
    description: Option<String>,
    price: Option<Decimal>,
    currency: String,
    url: Option<String>,
    image_url: Option<String>,
    has_uploaded_image: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    reservation: Option<ReservationView>,
}

pub async fn show(auth: Auth<User>, Params(share_token): Params<String>, request: Request) -> laravel::Result<Page> {
    let wishlist = Wishlist::query()
        .with(Wishlist::user)
        .filter(Wishlist::share_token.eq(&share_token))
        .first_or_fail()
        .await?;

    let viewer = auth.user().await?;
    let is_owner = viewer.as_ref().is_some_and(|user| wishlist.is_owned_by(user));
    let can_see_reservations = viewer.is_some() && !is_owner;

    let gifts_models = wishlist
        .gifts()
        .order_by(Gift::created_at.asc())
        .order_by(Gift::id.asc())
        .get()
        .await?;

    // Only load reservations for authenticated non-owners; owners never receive reservation state.
    let reservations_by_gift: HashMap<u64, u64> = if can_see_reservations && !gifts_models.is_empty() {
        let gift_ids: Vec<u64> = gifts_models.iter().map(|g| g.id).collect();
        Reservation::query()
            .filter(Reservation::gift_id.is_in(gift_ids))
            .get()
            .await?
            .into_iter()
            .map(|r| (r.gift_id, r.user_id))
            .collect()
    } else {
        HashMap::new()
    };

    let viewer_id = viewer.as_ref().map(|u| u.id);

    let gifts: Vec<GiftView> = gifts_models
        .into_iter()
        .map(|gift| {
            let reservation = if can_see_reservations {
                let reserved_by = reservations_by_gift.get(&gift.id).copied();
                Some(ReservationView {
                    is_reserved: reserved_by.is_some(),
                    is_reserved_by_me: reserved_by.is_some() && reserved_by == viewer_id,
                })
            } else {
                None
            };

            GiftView {
                id: gift.id,
                title: gift.title,
                description: gift.description,
                price: gift.price,
                currency: gift.currency,
                url: gift.url,
                image_url: gift.image_url,
                has_uploaded_image: gift.image_path.is_some(),
                reservation,
            }
        })
        .collect();

    let viewer_role = if is_owner {
        "owner"
    } else if viewer.is_some() {
        "friend"
    } else {
        "guest"
    };

    let share_url = format!("{}/w/{}", request.origin(), wishlist.share_token);

    let wishlist_detail = WishlistDetail {
        id: wishlist.id,
        title: wishlist.title,
        description: wishlist.description,
        event_date: wishlist.event_date,
        share_token: wishlist.share_token,
        share_url,
        owner_name: wishlist.user.name.clone(),
        created_at: wishlist.created_at,
    };

    Ok(inertia::render(
        "Wishlists/Show",
        props! {
            wishlist => wishlist_detail,
            gifts,
            viewerRole => viewer_role,
            canManage => is_owner,
            canReserve => can_see_reservations,
        },
    ))
}
