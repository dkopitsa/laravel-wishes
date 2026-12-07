use laravel::auth::Auth;
use laravel::inertia::{self, Page, props};

use crate::models::User;

pub async fn show(auth: Auth<User>) -> laravel::Result<Page> {
    let is_authenticated = auth.check().await?;

    Ok(inertia::render("Welcome", props! { is_authenticated }))
}
