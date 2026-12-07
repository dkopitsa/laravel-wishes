use laravel::auth::Auth;
use laravel::inertia;
use laravel::prelude::*;

use crate::http::handlers::wishlists;
use crate::models::User;

pub async fn home(auth: Auth<User>) -> laravel::Result<Response> {
    if auth.check().await? {
        return Ok(redirect!(wishlists::index).into_response());
    }

    Ok(inertia::render("Welcome", ()).into_response())
}
