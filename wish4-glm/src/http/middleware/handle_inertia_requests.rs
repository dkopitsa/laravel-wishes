use laravel::inertia::{self, Props, props};
use laravel::prelude::*;

use crate::events;
use crate::http::handlers::wishlists::CURRENCIES;
use crate::models::User;
use crate::support::Toast;

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let user: Option<User> = request.user().await?;
        let toast = request.session().ok().and_then(|session| session.get::<Toast>("toast"));

        Ok(props! {
            "auth.user" => user,
            toast,
            realtime => events::realtime_enabled(),
            currencies => CURRENCIES,
        })
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }
}
