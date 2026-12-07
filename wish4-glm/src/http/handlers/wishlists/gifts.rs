use laravel::http::UploadedFile;
use laravel::model::{create, update};
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::storage;

use crate::events::{self, WishlistChanged};
use crate::http::handlers::wishlists::WishlistPolicy;
use crate::models::{Gift, User, Wishlist};
use crate::support::Toast;

pub mod reservation;

#[laravel::input]
#[validate(authenticated)]
pub struct GiftForm {
    #[validate(required.message("Введите название подарка."), max_length(200).message("Название длиннее 200 символов."))]
    pub title: String,
    #[validate(max_length(2000).message("Описание длиннее 2000 символов."))]
    pub description: Option<String>,
    #[validate(
        decimal(0, 2).message("У цены не больше двух знаков после запятой."),
        min_value(0).message("Цена не может быть отрицательной.")
    )]
    pub price: Option<Decimal>,
    #[validate(url.message("Ссылка должна начинаться с http:// или https://."), max_length(2048).message("Ссылка длиннее 2048 символов."))]
    pub link: Option<String>,
    #[validate(image.message("Изображение должно быть картинкой: JPEG, PNG, GIF, BMP или WebP."), max_kilobytes(4096).message("Изображение больше 4 МБ."))]
    pub image: Option<UploadedFile>,
    #[validate(url.message("Адрес изображения должен начинаться с http:// или https://."), max_length(2048).message("Адрес изображения длиннее 2048 символов."))]
    pub image_url: Option<String>,
    #[serde(default)]
    pub remove_image: bool,
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    wishlist: Wishlist,
    Valid(form): Valid<GiftForm>,
) -> laravel::Result<Redirect> {
    user.authorize(WishlistPolicy::update, &wishlist).await?;

    let GiftForm {
        title,
        description,
        price,
        link,
        image,
        image_url,
        remove_image: _,
    } = form;
    let (image_path, image_url) = image_columns(image, image_url, false, (None, None)).await?;

    create!(Gift {
        wishlist: &wishlist,
        title,
        description,
        price,
        link,
        image_path,
        image_url,
    })
    .await?;

    changed(&wishlist).await;

    Ok(Redirect::back().with("toast", Toast::success("Подарок добавлен.")))
}

pub async fn update(
    Authenticated(user): Authenticated<User>,
    wishlist: Wishlist,
    mut gift: Gift,
    Valid(form): Valid<GiftForm>,
) -> laravel::Result<Redirect> {
    user.authorize(WishlistPolicy::update, &wishlist).await?;

    let GiftForm {
        title,
        description,
        price,
        link,
        image,
        image_url,
        remove_image,
    } = form;
    let previous = gift.image_path.clone();
    let (image_path, image_url) = image_columns(
        image,
        image_url,
        remove_image,
        (previous.as_deref(), gift.image_url.as_deref()),
    )
    .await?;
    let replaced = previous != image_path;

    update!(gift {
        title,
        description,
        price,
        link,
        image_path,
        image_url,
    })
    .await?;

    if replaced {
        forget_images([previous]).await;
    }

    changed(&wishlist).await;

    Ok(Redirect::back().with("toast", Toast::success("Подарок обновлён.")))
}

pub async fn destroy(
    Authenticated(user): Authenticated<User>,
    wishlist: Wishlist,
    gift: Gift,
) -> laravel::Result<Redirect> {
    user.authorize(WishlistPolicy::update, &wishlist).await?;

    let image = gift.image_path.clone();

    gift.delete().await?;

    forget_images([image]).await;

    changed(&wishlist).await;

    Ok(Redirect::back().with("toast", Toast::success("Подарок удалён.")))
}

/// Колонки изображения после формы. Новая загрузка важнее ссылки, ссылка важнее сохранённого
/// файла, а флажок «удалить» стирает текущее изображение, если нового нет. У подарка не бывает
/// двух изображений сразу: это требует и проверка `gifts_single_image_check` в базе.
async fn image_columns(
    uploaded: Option<UploadedFile>,
    linked: Option<String>,
    remove: bool,
    current: (Option<&str>, Option<&str>),
) -> laravel::Result<(Option<String>, Option<String>)> {
    if let Some(file) = uploaded {
        return Ok((Some(file.store("gifts").disk("public").await?), None));
    }

    if linked.is_some() {
        return Ok((None, linked));
    }

    if remove {
        return Ok((None, None));
    }

    Ok((current.0.map(str::to_owned), current.1.map(str::to_owned)))
}

/// Удаляет загруженные изображения подарков. Неудача не прерывает запрос: запись уже удалена, а
/// осиротевший файл не мешает приложению работать.
pub async fn forget_images(paths: impl IntoIterator<Item = Option<String>>) {
    let Ok(disk) = storage::disk("public") else {
        tracing::warn!("the public disk is unavailable, so uploaded gift images stay in place");

        return;
    };

    for path in paths.into_iter().flatten() {
        if let Err(error) = disk.delete(&path).await {
            tracing::warn!(%error, path, "couldn't delete an uploaded gift image");
        }
    }
}

async fn changed(wishlist: &Wishlist) {
    events::announce(WishlistChanged::of(wishlist)).await;
}
