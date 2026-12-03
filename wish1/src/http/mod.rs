mod accounts;
mod lists;
mod live;

use laravel::http::middleware::Throttle;
use laravel::prelude::*;
use laravel::view::Html;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use uuid::Uuid;

pub(crate) type ApiResult<T> = Result<T, ApiError>;

pub fn routes(route: &mut Router) {
    route.get("/", page);
    route.get("/lists/{list}", async |Params(_): Params<Uuid>| {
        page().await
    });
    route.get("/s/{token}", async |Params(_): Params<Uuid>| page().await);
    route.get("/assets/app.css", styles);
    route.get("/assets/app.js", script);

    route.get("/api/session", accounts::session);
    route
        .post("/api/register", accounts::register)
        .middleware(Throttle::per_minute(6).bucket("register"));
    route
        .post("/api/login", accounts::login)
        .middleware(Throttle::per_minute(10).bucket("login"));
    route.post("/api/logout", accounts::logout);

    route.get("/api/lists", lists::dashboard);
    route.post("/api/lists", lists::create_list);
    route.get("/api/lists/events", live::dashboard);
    route.get("/api/lists/{list}", lists::owned);
    route.patch("/api/lists/{list}", lists::update_list);
    route.delete("/api/lists/{list}", lists::delete_list);
    route.get("/api/lists/{list}/events", live::owned);
    route.post("/api/lists/{list}/gifts", lists::create_gift);
    route.patch("/api/lists/{list}/gifts/{gift}", lists::update_gift);
    route.delete("/api/lists/{list}/gifts/{gift}", lists::delete_gift);

    route.get("/api/shared/{token}", lists::shared);
    route
        .get("/api/shared/{token}/events", live::shared)
        .middleware(Throttle::per_minute(30).bucket("shared-events"));
    route.put("/api/shared/{token}/gifts/{gift}/reservation", lists::book);
    route.delete(
        "/api/shared/{token}/gifts/{gift}/reservation",
        lists::cancel,
    );
}

async fn page() -> Response {
    Html::raw(include_str!("../../resources/index.html")).with_headers([
        ("cache-control", "no-store"),
        ("referrer-policy", "no-referrer"),
        ("x-content-type-options", "nosniff"),
        ("x-robots-tag", "noindex, nofollow"),
        ("content-security-policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"),
    ])
}

async fn styles() -> Response {
    asset(
        "text/css; charset=utf-8",
        include_str!("../../resources/app.css"),
    )
}

async fn script() -> Response {
    asset(
        "text/javascript; charset=utf-8",
        include_str!("../../resources/app.js"),
    )
}

fn asset(content_type: &'static str, body: &'static str) -> Response {
    body.with_headers([
        ("content-type", content_type),
        ("cache-control", "no-cache"),
        ("x-content-type-options", "nosniff"),
    ])
}

fn json_response(status: StatusCode, data: Value) -> Response {
    (status, Json(data)).with_header("cache-control", "private, no-store")
}

fn read_json<T: DeserializeOwned>(request: &Request) -> ApiResult<T> {
    let content_type = request.header("content-type").unwrap_or_default();
    if !content_type
        .split(';')
        .next()
        .is_some_and(|mime| mime.trim().eq_ignore_ascii_case("application/json"))
    {
        return Err(ApiError(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "Ожидается запрос в формате JSON.",
        ));
    }
    let body = request
        .content()
        .ok_or_else(|| ApiError::invalid("Пустой запрос."))?;
    if body.len() > 32_768 {
        return Err(ApiError(
            StatusCode::PAYLOAD_TOO_LARGE,
            "Слишком большой запрос.",
        ));
    }
    serde_json::from_slice(body).map_err(|_| ApiError::invalid("Проверьте значения полей."))
}

pub(crate) struct ApiError(StatusCode, &'static str);

impl ApiError {
    fn invalid(message: &'static str) -> Self {
        Self(StatusCode::UNPROCESSABLE_ENTITY, message)
    }

    fn unauthorized() -> Self {
        Self(
            StatusCode::UNAUTHORIZED,
            "Войдите в аккаунт, чтобы продолжить.",
        )
    }

    pub(crate) fn forbidden(message: &'static str) -> Self {
        Self(StatusCode::FORBIDDEN, message)
    }

    pub(crate) fn not_found() -> Self {
        Self(StatusCode::NOT_FOUND, "Список или подарок недоступен.")
    }

    pub(crate) fn conflict(message: &'static str) -> Self {
        Self(StatusCode::CONFLICT, message)
    }

    pub(crate) fn internal(error: impl std::fmt::Display) -> Self {
        tracing::error!(%error, "Wishlist request failed");
        Self(
            StatusCode::SERVICE_UNAVAILABLE,
            "Сервис временно недоступен. Попробуйте ещё раз.",
        )
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        json_response(self.0, json!({ "message": self.1 }))
    }
}

impl From<laravel::Error> for ApiError {
    fn from(error: laravel::Error) -> Self {
        Self::internal(error)
    }
}

impl From<laravel::db::sqlx::Error> for ApiError {
    fn from(error: laravel::db::sqlx::Error) -> Self {
        Self::internal(error)
    }
}

fn clipped_text(input: String, min: usize, max: usize, message: &'static str) -> ApiResult<String> {
    let value = input.trim();
    if !(min..=max).contains(&value.chars().count())
        || value
            .chars()
            .any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t'))
    {
        return Err(ApiError::invalid(message));
    }
    Ok(value.to_owned())
}
