use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::http::middleware::PreventRequestForgery;
use laravel::prelude::*;

use crate::http::handlers::{auth, gifts, reservations, shared_wishlists, welcome, wishlists};

pub fn routes(route: &mut Router) {
    route.get("/", welcome::show);
    route.get("/w/{share_token}", shared_wishlists::show);

    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/login", auth::show_login);
        route.post("/login", auth::login);
        route.get("/register", auth::show_register);
        route.post("/register", auth::register);
    });

    route.middleware(Authenticate).group(|route| {
        route.post("/logout", auth::logout);

        route.get("/wishlists", wishlists::index);
        route.post("/wishlists", wishlists::store);
        route.patch("/wishlists/{wishlist}", wishlists::update);
        route.delete("/wishlists/{wishlist}", wishlists::destroy);

        route.post("/wishlists/{wishlist}/gifts", gifts::store);
        route.patch("/wishlists/{wishlist}/gifts/{gift}", gifts::update);
        route.delete("/wishlists/{wishlist}/gifts/{gift}", gifts::destroy);

        route.post("/w/{share_token}/gifts/{gift}/reservation", reservations::store);
        route.delete("/w/{share_token}/gifts/{gift}/reservation", reservations::destroy);
    });

    route
        .fallback(async || laravel::abort(404))
        .without_middleware::<PreventRequestForgery>();
}
