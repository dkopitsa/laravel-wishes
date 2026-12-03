use laravel::auth::Auth;
use laravel::axum::Json as Input;
use laravel::axum::http::StatusCode;
use laravel::http::{Json, NoContent};
use laravel::routing::Params;
use serde::Deserialize;
use serde_json::{Value, json};
use url::Url;
use uuid::Uuid;

use crate::store::{self, GiftFields, ListFields, ReservationOutcome};
use crate::user::User;

use super::accounts::Viewer;
use super::{clean, conflict, invalid, login_required, missing, title};

#[derive(Deserialize)]
pub struct Create<T> {
    id: Uuid,
    #[serde(flatten)]
    fields: T,
}

#[derive(Deserialize)]
pub struct ListInput {
    title: String,
    #[serde(default)]
    description: String,
}

impl ListInput {
    fn checked(self) -> laravel::Result<ListFields> {
        Ok(ListFields {
            title: title(self.title, 120)?,
            description: clean(self.description, 1000)?,
        })
    }
}

#[derive(Deserialize)]
pub struct GiftInput {
    #[serde(flatten)]
    fields: ListInput,
    price_kopecks: Option<i32>,
    product_url: Option<String>,
    image_url: Option<String>,
}

impl GiftInput {
    fn checked(self) -> laravel::Result<GiftFields> {
        if self
            .price_kopecks
            .is_some_and(|price| !(0..=1_000_000_000).contains(&price))
        {
            return Err(invalid("Укажите цену от 0 до 10 000 000 ₽."));
        }

        Ok(GiftFields {
            content: self.fields.checked()?,
            price_kopecks: self.price_kopecks,
            product_url: checked_url(self.product_url, false)?,
            image_url: checked_url(self.image_url, true)?,
        })
    }
}

fn checked_url(value: Option<String>, image: bool) -> laravel::Result<Option<String>> {
    let Some(value) = value
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return Ok(None);
    };
    let message = if image {
        "Укажите прямую HTTPS-ссылку на изображение."
    } else {
        "Укажите ссылку на товар, начинающуюся с https:// или http://."
    };
    let url = Url::parse(value).map_err(|_| invalid(message))?;
    if (url.scheme() != "https" && (image || url.scheme() != "http"))
        || !url.has_host()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.as_str().len() > 2048
        || value.chars().any(char::is_control)
    {
        return Err(invalid(message));
    }
    Ok(Some(url.into()))
}

async fn signed_in(auth: &Auth<User>) -> laravel::Result<User> {
    auth.user().await?.ok_or_else(login_required)
}

pub async fn index(auth: Auth<User>) -> laravel::Result<Json<Value>> {
    let user = signed_in(&auth).await?;
    let lists = store::dashboard(user.id).await?;
    Ok(Json(json!({ "lists": lists, "user": Viewer::from(user) })))
}

pub async fn show(Params(token): Params<Uuid>, auth: Auth<User>) -> laravel::Result<Json<Value>> {
    let user = auth.user().await?;
    let list = store::show_list(token, user.as_ref().map(|viewer| viewer.id))
        .await?
        .ok_or_else(missing)?;
    Ok(Json(
        json!({ "list": list, "user": user.map(Viewer::from) }),
    ))
}

pub async fn create(
    auth: Auth<User>,
    Input(input): Input<Create<ListInput>>,
) -> laravel::Result<(StatusCode, Json<Value>)> {
    let user = signed_in(&auth).await?;
    let token = store::create_list(user.id, input.id, input.fields.checked()?)
        .await?
        .ok_or_else(|| conflict("Не удалось создать список с этим идентификатором."))?;
    Ok((StatusCode::CREATED, Json(json!({ "token": token }))))
}

pub async fn update(
    Params(token): Params<Uuid>,
    auth: Auth<User>,
    Input(input): Input<ListInput>,
) -> laravel::Result<NoContent> {
    let user = signed_in(&auth).await?;
    modified(store::update_list(user.id, token, input.checked()?).await?)
}

pub async fn remove(Params(token): Params<Uuid>, auth: Auth<User>) -> laravel::Result<NoContent> {
    let user = signed_in(&auth).await?;
    modified(store::delete_list(user.id, token).await?)
}

pub async fn add_gift(
    Params(token): Params<Uuid>,
    auth: Auth<User>,
    Input(input): Input<Create<GiftInput>>,
) -> laravel::Result<NoContent> {
    let user = signed_in(&auth).await?;
    modified(store::add_gift(user.id, token, input.id, input.fields.checked()?).await?)
}

pub async fn update_gift(
    Params((token, gift)): Params<(Uuid, Uuid)>,
    auth: Auth<User>,
    Input(input): Input<GiftInput>,
) -> laravel::Result<NoContent> {
    let user = signed_in(&auth).await?;
    modified(store::update_gift(user.id, token, gift, input.checked()?).await?)
}

pub async fn remove_gift(
    Params((token, gift)): Params<(Uuid, Uuid)>,
    auth: Auth<User>,
) -> laravel::Result<NoContent> {
    let user = signed_in(&auth).await?;
    modified(store::delete_gift(user.id, token, gift).await?)
}

pub async fn reserve(
    Params((token, gift)): Params<(Uuid, Uuid)>,
    auth: Auth<User>,
) -> laravel::Result<NoContent> {
    let user = signed_in(&auth).await?;
    match store::reserve(token, gift, user.id).await? {
        ReservationOutcome::Done => Ok(NoContent),
        ReservationOutcome::Missing => Err(missing()),
        ReservationOutcome::OwnList => Err(laravel::abort_with(
            StatusCode::FORBIDDEN,
            "Бронировать подарки можно только в чужих списках.",
        )),
        ReservationOutcome::Taken => {
            Err(conflict("Этот подарок уже забронировал другой участник."))
        }
    }
}

pub async fn cancel(
    Params((token, gift, reservation)): Params<(Uuid, Uuid, Uuid)>,
    auth: Auth<User>,
) -> laravel::Result<NoContent> {
    let user = signed_in(&auth).await?;
    store::cancel(token, gift, user.id, reservation).await?;
    Ok(NoContent)
}

fn modified(found: bool) -> laravel::Result<NoContent> {
    if found { Ok(NoContent) } else { Err(missing()) }
}
