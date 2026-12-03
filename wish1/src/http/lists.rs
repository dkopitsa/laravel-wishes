use laravel::{auth::Auth, prelude::*};
use serde_json::json;
use url::Url;
use uuid::Uuid;

use super::{ApiError, ApiResult, accounts::actor, clipped_text, json_response, read_json};
use crate::{
    store::{self, Action, GiftFields, ListFields, View},
    user::User,
};

pub async fn dashboard(auth: Auth<User>) -> ApiResult<Response> {
    snapshot(View::Dashboard(actor(&auth).await?)).await
}

pub async fn owned(auth: Auth<User>, Params(id): Params<Uuid>) -> ApiResult<Response> {
    snapshot(View::List {
        id,
        viewer: Some(actor(&auth).await?),
        shared: false,
    })
    .await
}

pub async fn shared(auth: Auth<User>, Params(id): Params<Uuid>) -> ApiResult<Response> {
    snapshot(View::List {
        id,
        viewer: auth.user().await?.map(|user| user.id),
        shared: true,
    })
    .await
}

async fn snapshot(view: View) -> ApiResult<Response> {
    let data = view
        .read(&store::connection()?)
        .await?
        .ok_or_else(ApiError::not_found)?;
    Ok(json_response(StatusCode::OK, data))
}

pub async fn create_list(auth: Auth<User>, request: Request) -> ApiResult<Response> {
    mutate(
        auth,
        &request,
        Action::CreateList(list_fields(&request)?),
        StatusCode::CREATED,
    )
    .await
}

pub async fn update_list(
    auth: Auth<User>,
    Params(list): Params<Uuid>,
    request: Request,
) -> ApiResult<Response> {
    mutate(
        auth,
        &request,
        Action::UpdateList(list, list_fields(&request)?),
        StatusCode::OK,
    )
    .await
}

pub async fn delete_list(
    auth: Auth<User>,
    Params(list): Params<Uuid>,
    request: Request,
) -> ApiResult<Response> {
    mutate(auth, &request, Action::DeleteList(list), StatusCode::OK).await
}

pub async fn create_gift(
    auth: Auth<User>,
    Params(list): Params<Uuid>,
    request: Request,
) -> ApiResult<Response> {
    mutate(
        auth,
        &request,
        Action::CreateGift(list, gift_fields(&request)?),
        StatusCode::CREATED,
    )
    .await
}

pub async fn update_gift(
    auth: Auth<User>,
    Params((list, gift)): Params<(Uuid, Uuid)>,
    request: Request,
) -> ApiResult<Response> {
    mutate(
        auth,
        &request,
        Action::UpdateGift(list, gift, gift_fields(&request)?),
        StatusCode::OK,
    )
    .await
}

pub async fn delete_gift(
    auth: Auth<User>,
    Params((list, gift)): Params<(Uuid, Uuid)>,
    request: Request,
) -> ApiResult<Response> {
    mutate(
        auth,
        &request,
        Action::DeleteGift(list, gift),
        StatusCode::OK,
    )
    .await
}

pub async fn book(
    auth: Auth<User>,
    Params((token, gift)): Params<(Uuid, Uuid)>,
    request: Request,
) -> ApiResult<Response> {
    mutate(auth, &request, Action::Book(token, gift), StatusCode::OK).await
}

pub async fn cancel(
    auth: Auth<User>,
    Params((token, gift)): Params<(Uuid, Uuid)>,
    request: Request,
) -> ApiResult<Response> {
    mutate(auth, &request, Action::Cancel(token, gift), StatusCode::OK).await
}

async fn mutate(
    auth: Auth<User>,
    request: &Request,
    action: Action,
    status: StatusCode,
) -> ApiResult<Response> {
    let actor = actor(&auth).await?;
    let key = request
        .header("idempotency-key")
        .and_then(|value| Uuid::parse_str(value).ok())
        .ok_or_else(|| {
            ApiError::invalid("Для изменения требуется Idempotency-Key в формате UUID.")
        })?;
    let id = action.apply(actor, key).await?;
    Ok(json_response(status, json!({ "id": id })))
}

fn list_fields(request: &Request) -> ApiResult<ListFields> {
    let data: ListFields = read_json(request)?;
    Ok(ListFields {
        title: title(data.title)?,
        description: description(data.description)?,
    })
}

fn gift_fields(request: &Request) -> ApiResult<GiftFields> {
    let data: GiftFields = read_json(request)?;
    if data
        .price_kopecks
        .is_some_and(|price| !(0..=999_999_999).contains(&price))
    {
        return Err(ApiError::invalid("Укажите цену от 0 до 9 999 999,99 ₽."));
    }
    Ok(GiftFields {
        title: title(data.title)?,
        description: description(data.description)?,
        price_kopecks: data.price_kopecks,
        product_url: web_url(data.product_url, false)?,
        image_url: web_url(data.image_url, true)?,
    })
}

fn title(value: String) -> ApiResult<String> {
    let title = clipped_text(value, 1, 120, "Введите название длиной до 120 символов.")?;
    if title.chars().any(char::is_control) {
        return Err(ApiError::invalid("Название должно быть в одну строку."));
    }
    Ok(title)
}

fn description(value: String) -> ApiResult<String> {
    clipped_text(
        value,
        0,
        2000,
        "Описание должно содержать до 2000 символов.",
    )
}

fn web_url(value: Option<String>, image: bool) -> ApiResult<Option<String>> {
    let Some(value) = value.as_deref().map(str::trim).filter(|v| !v.is_empty()) else {
        return Ok(None);
    };
    let invalid = || {
        ApiError::invalid(if image {
            "Введите HTTPS-ссылку на изображение длиной до 2048 символов."
        } else {
            "Введите HTTP- или HTTPS-ссылку длиной до 2048 символов."
        })
    };
    let parsed = Url::parse(value).map_err(|_| invalid())?;
    if !matches!(parsed.scheme(), "http" | "https")
        || (image && parsed.scheme() != "https")
        || parsed.host_str().is_none()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || value.chars().any(char::is_control)
        || parsed.as_str().len() > 2048
    {
        return Err(invalid());
    }
    Ok(Some(parsed.into()))
}
