use laravel::http::middleware::PreventRequestForgery;
use laravel::prelude::*;

use crate::http::handlers::{accounts, lists, welcome};
use laravel::http::middleware::Throttle;

pub fn routes(route: &mut Router) {
    route.get("/", welcome::show);
    route.get("/s/{id}", welcome::show);
    route.get("/me", lists::index);
    route
        .post("/login", accounts::login)
        .middleware(Throttle::per_minute(12));
    route
        .post("/register", accounts::register)
        .middleware(Throttle::per_minute(8));
    route.post("/logout", accounts::logout);
    route.get("/lists/{id}", lists::show);
    route.get("/lists/{id}/events", lists::events);
    route.put("/lists/{id}", lists::store);
    route.patch("/lists/{id}", lists::update);
    route.delete("/lists/{id}", lists::destroy);
    route.put("/lists/{list}/gifts/{id}", lists::gift);
    route.put("/lists/{list}/gifts/{id}/reservation", lists::reserve);
    route.delete("/lists/{list}/gifts/{id}/reservation", lists::release);

    route
        .fallback(async || laravel::abort(404))
        .without_middleware::<PreventRequestForgery>();
}
