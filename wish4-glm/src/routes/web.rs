use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::http::middleware::PreventRequestForgery;
use laravel::prelude::*;
use laravel::routing::resource;

use crate::http::handlers::{auth, pages, shared_wishlists, wishlists};

pub fn routes(route: &mut Router) {
    route.get("/", pages::home);

    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/login", auth::show_login);
        route.get("/register", auth::show_register);
    });

    route.post("/login", auth::login);
    route.post("/register", auth::register);

    route.middleware(Authenticate).group(|route| {
        route.post("/logout", auth::logout);

        resource!(wishlists);
        resource!(wishlists::share_token).single();
        resource!(wishlists::gifts).scope_bindings();
        resource!(wishlists::gifts::reservation).single().scope_bindings();
    });

    // Список по ссылке: открывают все, у кого есть ссылка, бронируют только вошедшие.
    route.get("/w/{wishlist:share_token}", shared_wishlists::show);

    route
        .fallback(async || laravel::abort(404))
        .without_middleware::<PreventRequestForgery>();
}
