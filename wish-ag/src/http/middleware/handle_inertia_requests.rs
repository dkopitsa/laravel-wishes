use laravel::inertia::{self, Props, props};
use laravel::prelude::*;
use serde::Serialize;

use crate::models::User;

#[derive(Serialize)]
struct AuthUser {
    id: u64,
    name: String,
    email: String,
}

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let user = request.user::<User>().await?.map(|u| AuthUser {
            id: u.id,
            name: u.name,
            email: u.email,
        });

        Ok(props! {
            name => laravel::config().app.name.clone(),
            auth => serde_json::json!({ "user": user }),
            status => request.session().ok().and_then(|session| session.get::<String>("status")),
        })
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }

    fn configure(&self, config: inertia::Config) -> inertia::Config {
        config.encrypt_history(true)
    }
}
