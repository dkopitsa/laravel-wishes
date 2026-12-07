use laravel::foundation::ApplicationBuilder;
use laravel::http::Method;
use laravel::inertia;
use laravel::prelude::*;
use laravel::{Application, model};
use serde_json::json;

use crate::http::handlers::{shared_wishlists, wishlists};
use crate::http::middleware::HandleInertiaRequests;
use crate::models::{GiftAlreadyReserved, User};
use crate::routes;
use crate::support::Toast;

laravel::db::migrations!(fn migrations = "database/migrations");

pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_migrations(migrations())
        .with_schema(laravel::db::schema!("database/schema"))
        .with_auth(|auth, _| {
            auth.session::<model::Users<User>>();
        })
        .with_routing(|routing, _| {
            routing
                .web(routes::web::routes)
                .channels(routes::channels::routes)
                .health("/up");
        })
        .with_errors(|errors, _| {
            // Конфликт брони: API-клиент получает 409, браузер возвращается к списку с уведомлением...
            errors.render(|error: &GiftAlreadyReserved, request, status| {
                if request.wants_json() {
                    let body = json!({ "message": error.to_string() });

                    return Some((status, Json(body)).into_response());
                }

                Some(back_with(Toast::error(error.to_string())))
            });

            // Отказ формы Inertia возвращает пользователя к форме с объяснением, а не показывает
            // страницу ошибки поверх открытого списка.
            errors.respond(|response, error, request| {
                if let Some(stale) = stale_list_page(response.status(), request) {
                    return stale;
                }

                let is_form = is_inertia(request) && !matches!(*request.method(), Method::GET | Method::HEAD);

                if !is_form {
                    return response;
                }

                let toast = match response.status().as_u16() {
                    419 => Toast::error("Страница устарела: сессия закончилась. Обновите страницу и повторите."),
                    404 => Toast::error("Этого больше нет: список изменился. Страница обновлена."),
                    403 => Toast::error(error.to_string()),
                    _ => return response,
                };

                back_with(toast)
            });
        })
        .with_middleware(|middleware, _| {
            middleware.web(|web| {
                web.append(inertia::middleware(HandleInertiaRequests));
            });
        })
}

pub fn create() -> Application {
    configure().create()
}

/// Страница списка, открытая в браузере, устарела: список удалили или перевыпустили ссылку. Вместо
/// страницы с ошибкой пользователь возвращается на главную с объяснением.
fn stale_list_page(status: StatusCode, request: &Request) -> Option<Response> {
    let open_page = is_inertia(request) && matches!(*request.method(), Method::GET | Method::HEAD);
    let list_page = request.route_is(wishlists::show) || request.route_is(shared_wishlists::show);

    if status != StatusCode::NOT_FOUND || !open_page || !list_page {
        return None;
    }

    let home = if request.path().starts_with("/wishlists") {
        "/wishlists"
    } else {
        "/"
    };
    let toast = Toast::info("Список больше недоступен: владелец удалил его или сменил ссылку.");

    Some(Redirect::to(home).with("toast", toast).into_response())
}

/// Возврат к форме с уведомлением. Работает и для отказа CSRF: сессия к этому моменту уже есть.
fn back_with(toast: Toast) -> Response {
    Redirect::back().status(303).with("toast", toast).into_response()
}

fn is_inertia(request: &Request) -> bool {
    request.header("x-inertia").is_some()
}
