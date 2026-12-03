mod accounts;
mod lists;
mod live;

use laravel::axum::http::{HeaderValue, StatusCode};
use laravel::axum::response::Html;
use laravel::http::middleware::Throttle;
use laravel::http::{Next, Request, Response, middleware};
use laravel::routing::Router;

pub fn routes(route: &mut Router) {
    route.get("/", page);
    route.get("/lists", page);
    route.get("/w/{token}", page);
    route.get("/login", page);
    route.get("/register", page);

    route.get("/api/session", accounts::session);
    route
        .post("/api/login", accounts::login)
        .middleware(Throttle::per_minute(8).bucket("login"));
    route
        .post("/api/register", accounts::register)
        .middleware(Throttle::per_minute(5).bucket("register"));
    route.post("/api/logout", accounts::logout);

    route.get("/api/lists", lists::index);
    route.post("/api/lists", lists::create);
    route.get("/api/lists/{token}", lists::show);
    route.put("/api/lists/{token}", lists::update);
    route.delete("/api/lists/{token}", lists::remove);
    route.post("/api/lists/{token}/gifts", lists::add_gift);
    route.put("/api/lists/{token}/gifts/{gift}", lists::update_gift);
    route.delete("/api/lists/{token}/gifts/{gift}", lists::remove_gift);
    route.put(
        "/api/lists/{token}/gifts/{gift}/reservation",
        lists::reserve,
    );
    route.delete(
        "/api/lists/{token}/gifts/{gift}/reservation/{reservation}",
        lists::cancel,
    );

    route.get("/api/live", live::dashboard);
    route.get("/api/live/{token}", live::wishlist);
}

async fn page() -> Html<&'static str> {
    Html(include_str!("../../resources/index.html"))
}

#[middleware]
pub async fn security_headers(request: Request, next: Next) -> Response {
    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    for (name, value) in [
        ("cache-control", "private, no-store"),
        ("referrer-policy", "no-referrer"),
        ("x-content-type-options", "nosniff"),
        ("x-robots-tag", "noindex, nofollow"),
        (
            "content-security-policy",
            "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
        ),
    ] {
        headers.insert(name, HeaderValue::from_static(value));
    }
    response
}

fn invalid(message: &'static str) -> laravel::Error {
    laravel::abort_with(StatusCode::UNPROCESSABLE_ENTITY, message)
}

fn login_required() -> laravel::Error {
    laravel::abort_with(
        StatusCode::UNAUTHORIZED,
        "Войдите в аккаунт, чтобы продолжить.",
    )
}

fn missing() -> laravel::Error {
    laravel::abort_with(StatusCode::NOT_FOUND, "Список или подарок недоступен.")
}

fn conflict(message: &'static str) -> laravel::Error {
    laravel::abort_with(StatusCode::CONFLICT, message)
}

fn clean(value: String, max: usize) -> laravel::Result<String> {
    let value = value.trim();
    if value.chars().count() > max || value.contains('\0') {
        return Err(invalid("Проверьте длину и содержимое полей."));
    }
    Ok(value.to_owned())
}

fn title(value: String, max: usize) -> laravel::Result<String> {
    let value = clean(value, max)?;
    if value.is_empty() {
        return Err(invalid("Заполните обязательные поля."));
    }
    Ok(value)
}
