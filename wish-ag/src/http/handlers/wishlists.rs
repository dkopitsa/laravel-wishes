use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::storage;
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use serde::Serialize;

use crate::events::{WishlistUpdated, broadcast_to_others};
use crate::http::handlers::shared_wishlists;
use crate::models::{Gift, Reservation, User, Wishlist, WishlistPolicy};

#[laravel::input(fills = Wishlist)]
#[validate(authenticated)]
pub struct StoreWishlist {
    #[validate(required, max_length(160))]
    pub title: String,
    #[validate(max_length(2000))]
    pub description: Option<String>,
    pub event_date: Option<Date>,
}

#[laravel::input(fills = Wishlist)]
#[validate(authenticated)]
pub struct UpdateWishlist {
    #[validate(required, max_length(160))]
    pub title: String,
    #[validate(max_length(2000))]
    pub description: Option<String>,
    pub event_date: Option<Date>,
}

#[derive(Serialize)]
struct WishlistSummary {
    id: u64,
    title: String,
    description: Option<String>,
    event_date: Option<Date>,
    share_token: String,
    share_url: String,
    gifts_count: u64,
    created_at: Timestamp,
}

#[derive(Serialize)]
struct MyReservationItem {
    id: u64,
    gift_id: u64,
    gift_title: String,
    gift_price: Option<Decimal>,
    gift_currency: String,
    gift_image_url: Option<String>,
    wishlist_title: String,
    wishlist_share_token: String,
    wishlist_owner_name: String,
    reserved_at: Timestamp,
}

#[laravel::auth::page(home)]
pub async fn index(Authenticated(user): Authenticated<User>, request: Request) -> laravel::Result<Page> {
    let origin = request.origin().to_owned();

    let own_wishlists = user
        .wishlists()
        .with_count(Wishlist::gifts)
        .order_by(Wishlist::created_at.desc())
        .order_by(Wishlist::id.desc())
        .get()
        .await?;

    let wishlists: Vec<WishlistSummary> = own_wishlists
        .into_iter()
        .map(|w| {
            let share_url = format!("{origin}/w/{}", w.share_token);
            let gifts_count = w.gifts.count();
            WishlistSummary {
                id: w.id,
                title: w.title,
                description: w.description,
                event_date: w.event_date,
                share_token: w.share_token,
                share_url,
                gifts_count,
                created_at: w.created_at,
            }
        })
        .collect();

    let reservations = user
        .reservations()
        .with(Reservation::gift.with(Gift::wishlist.with(Wishlist::user)))
        .order_by(Reservation::created_at.desc())
        .order_by(Reservation::id.desc())
        .get()
        .await?;

    let my_reservations: Vec<MyReservationItem> = reservations
        .into_iter()
        .map(|r| MyReservationItem {
            id: r.id,
            gift_id: r.gift_id,
            gift_title: r.gift.title.clone(),
            gift_price: r.gift.price.clone(),
            gift_currency: r.gift.currency.clone(),
            gift_image_url: r.gift.image_url.clone(),
            wishlist_title: r.gift.wishlist.title.clone(),
            wishlist_share_token: r.gift.wishlist.share_token.clone(),
            wishlist_owner_name: r.gift.wishlist.user.name.clone(),
            reserved_at: r.created_at,
        })
        .collect();

    Ok(inertia::render(
        "Wishlists/Index",
        props! { wishlists, my_reservations },
    ))
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(form): Valid<StoreWishlist>,
) -> laravel::Result<Redirect> {
    let share_token = Wishlist::generate_share_token();

    let wishlist = create!(Wishlist {
        user: &user,
        share_token,
        ..form
    })
    .await?;

    inertia::flash("toast", "Список желаний создан!")?;

    Ok(redirect!(shared_wishlists::show, wishlist.share_token))
}

pub async fn update(
    Authenticated(user): Authenticated<User>,
    mut wishlist: Wishlist,
    Valid(form): Valid<UpdateWishlist>,
) -> laravel::Result<Redirect> {
    user.authorize(WishlistPolicy::update, &wishlist).await?;

    update!(wishlist { ..form }).await?;

    broadcast_to_others(WishlistUpdated {
        share_token: wishlist.share_token.clone(),
        wishlist_id: wishlist.id,
        kind: "wishlist_updated".to_owned(),
        gift_id: None,
    })
    .await;

    inertia::flash("toast", "Список желаний обновлён.")?;

    Ok(Redirect::back())
}

pub async fn destroy(Authenticated(user): Authenticated<User>, wishlist: Wishlist) -> laravel::Result<Redirect> {
    user.authorize(WishlistPolicy::delete, &wishlist).await?;

    let image_paths: Vec<String> = wishlist
        .gifts()
        .filter(Gift::image_path.is_not_null())
        .pluck(Gift::image_path)
        .await?
        .into_iter()
        .flatten()
        .collect();

    let share_token = wishlist.share_token.clone();
    let wishlist_id = wishlist.id;

    wishlist.delete().await?;

    if let Ok(public_disk) = storage::disk("public") {
        for path in image_paths {
            let _ = public_disk.delete(&path).await;
        }
    }

    broadcast_to_others(WishlistUpdated {
        share_token,
        wishlist_id,
        kind: "wishlist_deleted".to_owned(),
        gift_id: None,
    })
    .await;

    inertia::flash("toast", "Список желаний удалён.")?;

    Ok(redirect!(index))
}
