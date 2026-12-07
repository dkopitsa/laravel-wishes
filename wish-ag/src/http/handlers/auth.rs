use laravel::auth::Auth;
use laravel::hash::Password;
use laravel::inertia::{self, Inertia, Page, props};
use laravel::model::create;
use laravel::prelude::*;
use laravel::rate_limit::{self, Limit};
use laravel::validation::{ValidRequest, invalid};

use crate::http::handlers::wishlists;
use crate::models::User;

#[laravel::query]
pub struct AuthQuery {
    pub redirect: Option<String>,
}

#[laravel::input]
#[validate(anyone)]
pub struct LoginInput {
    #[transform(lowercase)]
    #[validate(required, email)]
    pub email: String,
    #[validate(required)]
    pub password: Password,
    #[serde(default)]
    pub remember: bool,
    pub redirect: Option<String>,
}

#[laravel::input]
#[validate(anyone)]
pub struct RegisterInput {
    #[validate(required, max_length(100))]
    pub name: String,
    #[transform(lowercase)]
    #[validate(required, email, max_length(255), unique(User::email))]
    pub email: String,
    #[validate(required, password, confirmed)]
    pub password: Password,
    pub redirect: Option<String>,
}

#[laravel::auth::page(login)]
pub async fn show_login(Query(query): Query<AuthQuery>) -> Page {
    let redirect = sanitize_redirect(query.redirect.as_deref());

    inertia::render("Auth/Login", props! { redirect })
}

pub async fn login(auth: Auth<User>, input: ValidRequest<LoginInput>) -> laravel::Result<Redirect> {
    let limit = Limit::per_minute(10);
    let key = format!("login:{}|{}", input.email, input.request().ip());

    rate_limit::check(&key, limit).await??;

    let Some(user) = auth.validate(&input.email, &input.password).await? else {
        rate_limit::hit(&key, limit).await?;
        invalid!(email => "Неверный email или пароль.");
    };

    rate_limit::clear(&key).await?;
    auth.login(&user).remember(input.remember).await?;

    if let Some(target) = sanitize_redirect(input.redirect.as_deref()) {
        return Ok(Redirect::to(target));
    }

    Ok(Redirect::intended(wishlists::index, ()))
}

pub async fn show_register(Query(query): Query<AuthQuery>) -> Page {
    let redirect = sanitize_redirect(query.redirect.as_deref());

    inertia::render("Auth/Register", props! { redirect })
}

pub async fn register(auth: Auth<User>, Valid(form): Valid<RegisterInput>) -> laravel::Result<Redirect> {
    let user = create!(User {
        name: &form.name,
        email: &form.email,
        password: &form.password,
    })
    .await?;

    auth.login(&user).remember(true).await?;
    inertia::flash("toast", "Добро пожаловать! Аккаунт создан.")?;

    if let Some(target) = sanitize_redirect(form.redirect.as_deref()) {
        return Ok(Redirect::to(target));
    }

    Ok(redirect!(wishlists::index))
}

pub async fn logout(auth: Auth<User>, inertia: Inertia) -> laravel::Result<Redirect> {
    auth.logout().await?;
    inertia.clear_history();

    Ok(Redirect::to("/"))
}

fn sanitize_redirect(candidate: Option<&str>) -> Option<String> {
    let path = candidate?.trim();
    if path.starts_with('/') && !path.starts_with("//") && !path.contains('\\') {
        Some(path.to_owned())
    } else {
        None
    }
}
