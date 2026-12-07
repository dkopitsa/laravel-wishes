use laravel::inertia::{self, Page, Prop, props};
use laravel::model::{create, update};
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::storage;
use serde::Serialize;

use crate::events::{self, ReservationsChanged, WishlistChanged};
use crate::http::handlers::shared_wishlists;
use crate::models::{Gift, User, Wishlist, WishlistPolicy};
use crate::support::Toast;

pub mod gifts;
pub mod share_token;

/// Валюты для формы списка. Цена хранится числом, а валюта подставляется при показе.
pub const CURRENCIES: [&str; 6] = ["RUB", "USD", "EUR", "GBP", "BYN", "KZT"];

#[laravel::input]
#[validate(authenticated)]
pub struct WishlistForm {
    #[validate(required.message("Введите название списка."), max_length(100).message("Название длиннее 100 символов."))]
    pub title: String,
    #[validate(max_length(1000).message("Описание длиннее 1000 символов."))]
    pub description: Option<String>,
    #[validate(
        required.message("Выберите валюту."),
        regex(r"\A[A-Z]{3}\z").message("Валюта — это трёхбуквенный код, например RUB.")
    )]
    pub currency: String,
}

#[derive(Serialize)]
pub struct WishlistSummary {
    pub id: i64,
    pub title: String,
    pub description: Option<String>,
    pub currency: String,
    pub gifts_count: u64,
    pub share_url: String,
}

#[derive(Serialize)]
pub struct WishlistView {
    pub id: i64,
    pub title: String,
    pub description: Option<String>,
    pub currency: String,
    pub share_url: String,
    pub is_owner: bool,
    pub owner_name: String,
}

#[derive(Serialize)]
pub struct GiftView {
    pub id: i64,
    pub title: String,
    pub description: Option<String>,
    pub price: Option<Decimal>,
    pub link: Option<String>,
    pub image: Option<String>,
    /// Внешняя ссылка на картинку, если изображение добавлено ссылкой, а не файлом.
    pub image_link: Option<String>,
    /// Владельцу списка поле недоступно: он не должен ничего знать о бронях.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reservation: Option<ReservationState>,
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ReservationState {
    Available,
    Mine,
    Taken,
}

/// Кто смотрит список. От этого зависит, какие брони ему показывают.
#[derive(Clone, Copy)]
enum Audience {
    Owner,
    Guest,
    Viewer(i64),
}

#[laravel::auth::page(home)]
pub async fn index(user: Authenticated<User>) -> laravel::Result<Page> {
    let wishlists = Wishlist::query()
        .filter(Wishlist::user_id.eq(user.id))
        .with_count(Wishlist::gifts)
        .latest(Wishlist::updated_at)
        .get()
        .await?;

    let wishlists = wishlists
        .iter()
        .map(wishlist_summary)
        .collect::<laravel::Result<Vec<_>>>()?;

    Ok(inertia::render("Wishlists/Index", props! { wishlists }))
}

pub async fn show(Authenticated(user): Authenticated<User>, wishlist: Wishlist) -> laravel::Result<Page> {
    user.authorize(WishlistPolicy::view, &wishlist).await?;

    page(wishlist, Some(&user)).await
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(form): Valid<WishlistForm>,
) -> laravel::Result<Redirect> {
    let wishlist = create!(Wishlist {
        user: &user,
        title: form.title,
        description: form.description,
        currency: form.currency,
        share_token: laravel::str::random(32),
    })
    .await?;

    Ok(redirect!(show, &wishlist).with("toast", Toast::success("Список создан.")))
}

pub async fn update(
    Authenticated(user): Authenticated<User>,
    mut wishlist: Wishlist,
    Valid(form): Valid<WishlistForm>,
) -> laravel::Result<Redirect> {
    user.authorize(WishlistPolicy::update, &wishlist).await?;

    update!(wishlist {
        title: form.title,
        description: form.description,
        currency: form.currency,
    })
    .await?;

    events::announce(WishlistChanged::of(&wishlist)).await;

    Ok(Redirect::back().with("toast", Toast::success("Список обновлён.")))
}

pub async fn destroy(Authenticated(user): Authenticated<User>, wishlist: Wishlist) -> laravel::Result<Redirect> {
    user.authorize(WishlistPolicy::delete, &wishlist).await?;

    let images = wishlist.gifts().pluck(Gift::image_path).await?;
    let changed = WishlistChanged::of(&wishlist);

    wishlist.delete().await?;

    gifts::forget_images(images).await;

    events::announce(changed).await;

    Ok(redirect!(index).with("toast", Toast::success("Список удалён.")))
}

/// Страница списка для владельца и для того, кто открыл ссылку. Разница в том, что владелец не
/// получает ни статусов броней, ни подписки на их изменения.
pub async fn page(mut wishlist: Wishlist, viewer: Option<&User>) -> laravel::Result<Page> {
    let is_owner = wishlist.is_owned_by(viewer);
    let audience = if is_owner {
        Audience::Owner
    } else {
        viewer.map_or(Audience::Guest, |user| Audience::Viewer(user.id))
    };

    let share_url = route!(shared_wishlists::show, &wishlist)?;

    wishlist.load(Wishlist::user).await?;

    let gifts = inertia::lazy({
        let wishlist_id = wishlist.id;

        async move || gifts_on(wishlist_id, audience).await
    });
    let gifts = live_gifts(gifts, &wishlist, is_owner)?;

    Ok(inertia::render(
        "Wishlists/Show",
        props! {
            wishlist => WishlistView {
                id: wishlist.id,
                title: wishlist.title,
                description: wishlist.description,
                currency: wishlist.currency,
                share_url,
                is_owner,
                owner_name: wishlist.user.name.clone(),
            },
            gifts => gifts,
            can_book => matches!(audience, Audience::Viewer(_)),
        },
    ))
}

fn wishlist_summary(wishlist: &Wishlist) -> laravel::Result<WishlistSummary> {
    Ok(WishlistSummary {
        id: wishlist.id,
        title: wishlist.title.clone(),
        description: wishlist.description.clone(),
        currency: wishlist.currency.clone(),
        gifts_count: wishlist.gifts.count(),
        share_url: route!(shared_wishlists::show, wishlist)?,
    })
}

/// Подписывает список подарков на каналы списка. Канал броней получает каждый, кроме владельца.
fn live_gifts(gifts: Prop, wishlist: &Wishlist, is_owner: bool) -> laravel::Result<Prop> {
    if !events::realtime_enabled() {
        return Ok(gifts);
    }

    let gifts = gifts.live(inertia::on_channel::<WishlistChanged>(events::wishlist_channel(
        wishlist,
    )?));

    if is_owner {
        return Ok(gifts);
    }

    Ok(gifts.live(inertia::on_channel::<ReservationsChanged>(
        events::reservations_channel(wishlist)?,
    )))
}

async fn gifts_on(wishlist_id: i64, audience: Audience) -> laravel::Result<Vec<GiftView>> {
    let mut gifts = Gift::query()
        .filter(Gift::wishlist_id.eq(wishlist_id))
        .order_by(Gift::created_at)
        .order_by(Gift::id)
        .get()
        .await?;

    // Владельцу списка бронь не показывает никто: для него запросы к броням не делаются вовсе...
    if matches!(audience, Audience::Owner) {
        return gift_views(&gifts, None).await;
    }

    gifts.load(Gift::reservation).await?;

    let viewer_id = match audience {
        Audience::Viewer(user_id) => Some(user_id),
        Audience::Owner | Audience::Guest => None,
    };

    gift_views(&gifts, viewer_id).await
}

async fn gift_views(gifts: &[Gift], viewer_id: Option<i64>) -> laravel::Result<Vec<GiftView>> {
    let disk = storage::disk("public")?;
    let mut views = Vec::with_capacity(gifts.len());

    for gift in gifts {
        let image = match (&gift.image_path, &gift.image_url) {
            (Some(path), _) => Some(disk.url(path).await?),
            (None, Some(url)) => Some(url.clone()),
            (None, None) => None,
        };

        // Гость видит, свободен ли подарок; вошедший — отличает свою бронь от чужой...
        let reservation = gift.reservation.is_loaded().then(|| match gift.reserved_by() {
            None => ReservationState::Available,
            Some(holder) if Some(holder) == viewer_id => ReservationState::Mine,
            Some(_) => ReservationState::Taken,
        });

        views.push(GiftView {
            id: gift.id,
            title: gift.title.clone(),
            description: gift.description.clone(),
            price: gift.price.clone(),
            link: gift.link.clone(),
            image,
            image_link: gift.image_url.clone(),
            reservation,
        });
    }

    Ok(views)
}
