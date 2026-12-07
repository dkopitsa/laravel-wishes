use laravel::http::UploadedFile;
use laravel::inertia;
use laravel::model::{create, update};
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::storage;

use crate::events::{WishlistUpdated, broadcast_to_others};
use crate::models::{Gift, User, Wishlist, WishlistPolicy};

#[laravel::input]
#[validate(authenticated)]
pub struct StoreGift {
    #[validate(required, max_length(200))]
    pub title: String,
    #[validate(max_length(2000))]
    pub description: Option<String>,
    #[validate(min_value(0))]
    pub price: Option<Decimal>,
    #[validate(one_of("RUB", "USD", "EUR"))]
    pub currency: Option<String>,
    #[validate(url, max_length(2048))]
    pub url: Option<String>,
    #[validate(url, max_length(2048))]
    pub image_url: Option<String>,
    #[validate(image, max_kilobytes(4096))]
    pub image_file: Option<UploadedFile>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct UpdateGift {
    #[validate(required, max_length(200))]
    pub title: String,
    #[validate(max_length(2000))]
    pub description: Option<String>,
    #[validate(min_value(0))]
    pub price: Option<Decimal>,
    #[validate(one_of("RUB", "USD", "EUR"))]
    pub currency: Option<String>,
    #[validate(url, max_length(2048))]
    pub url: Option<String>,
    #[validate(url, max_length(2048))]
    pub image_url: Option<String>,
    #[validate(image, max_kilobytes(4096))]
    pub image_file: Option<UploadedFile>,
    #[serde(default)]
    pub remove_image: bool,
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    wishlist: Wishlist,
    Valid(form): Valid<StoreGift>,
) -> laravel::Result<Redirect> {
    user.authorize(WishlistPolicy::manage_gifts, &wishlist).await?;

    let (image_url, image_path) = if let Some(file) = form.image_file {
        let path = file.store("gifts").disk("public").await?;
        (Some(format!("/storage/{path}")), Some(path))
    } else {
        (form.image_url, None)
    };

    let price = form.price.map(|p| p.round(2));
    let currency = form.currency.unwrap_or_else(|| "RUB".to_owned());

    let gift = create!(Gift {
        wishlist: &wishlist,
        title: form.title,
        description: form.description,
        price,
        currency,
        url: form.url,
        image_url,
        image_path,
    })
    .await?;

    broadcast_to_others(WishlistUpdated {
        share_token: wishlist.share_token.clone(),
        wishlist_id: wishlist.id,
        kind: "gift_added".to_owned(),
        gift_id: Some(gift.id),
    })
    .await;

    inertia::flash("toast", "Подарок добавлен в список!")?;

    Ok(Redirect::back())
}

pub async fn update(
    Authenticated(user): Authenticated<User>,
    wishlist: Wishlist,
    mut gift: Gift,
    Valid(form): Valid<UpdateGift>,
) -> laravel::Result<Redirect> {
    laravel::abort_if(gift.wishlist_id != wishlist.id, 404)?;
    user.authorize(WishlistPolicy::manage_gifts, &wishlist).await?;

    let previous_image_path = gift.image_path.clone();
    let mut old_path_to_delete: Option<String> = None;

    let (image_url, image_path) = if let Some(file) = form.image_file {
        let path = file.store("gifts").disk("public").await?;
        old_path_to_delete = previous_image_path;
        (Some(format!("/storage/{path}")), Some(path))
    } else if form.remove_image {
        old_path_to_delete = previous_image_path;
        (None, None)
    } else if let Some(url) = form.image_url {
        old_path_to_delete = previous_image_path;
        (Some(url), None)
    } else if previous_image_path.is_some() {
        (gift.image_url.clone(), previous_image_path)
    } else {
        (None, None)
    };

    let price = form.price.map(|p| p.round(2));
    let currency = form.currency.unwrap_or_else(|| gift.currency.clone());

    update!(gift {
        title: form.title,
        description: form.description,
        price,
        currency,
        url: form.url,
        image_url,
        image_path,
    })
    .await?;

    if let Some(old_path) = old_path_to_delete
        && let Ok(public_disk) = storage::disk("public")
    {
        let _ = public_disk.delete(&old_path).await;
    }

    broadcast_to_others(WishlistUpdated {
        share_token: wishlist.share_token.clone(),
        wishlist_id: wishlist.id,
        kind: "gift_updated".to_owned(),
        gift_id: Some(gift.id),
    })
    .await;

    inertia::flash("toast", "Подарок обновлён.")?;

    Ok(Redirect::back())
}

pub async fn destroy(
    Authenticated(user): Authenticated<User>,
    wishlist: Wishlist,
    gift: Gift,
) -> laravel::Result<Redirect> {
    laravel::abort_if(gift.wishlist_id != wishlist.id, 404)?;
    user.authorize(WishlistPolicy::manage_gifts, &wishlist).await?;

    let gift_id = gift.id;
    let image_path = gift.image_path.clone();

    gift.delete().await?;

    if let Some(path) = image_path
        && let Ok(public_disk) = storage::disk("public")
    {
        let _ = public_disk.delete(&path).await;
    }

    broadcast_to_others(WishlistUpdated {
        share_token: wishlist.share_token.clone(),
        wishlist_id: wishlist.id,
        kind: "gift_deleted".to_owned(),
        gift_id: Some(gift_id),
    })
    .await;

    inertia::flash("toast", "Подарок удалён.")?;

    Ok(Redirect::back())
}
