use laravel::auth::Auth;
use laravel::hash::Password;
use laravel::inertia::{self, Inertia, Page};
use laravel::model::create;
use laravel::prelude::*;
use laravel::rate_limit::{self, Limit};
use laravel::validation::ValidRequest;

use crate::http::handlers::{pages, wishlists};
use crate::models::User;

#[laravel::input]
#[validate(anyone)]
pub struct Login {
    #[transform(lowercase)]
    #[validate(required.message("Введите email."), email.message("Введите корректный email."))]
    pub email: String,
    #[validate(required.message("Введите пароль."))]
    pub password: Password,
    #[serde(default)]
    pub remember: bool,
}

#[laravel::input]
#[validate(anyone)]
pub struct SignUp {
    #[validate(required.message("Введите имя."), max_length(255).message("Имя длиннее 255 символов."))]
    pub name: String,
    #[transform(lowercase)]
    #[validate(
        bail,
        required.message("Введите email."),
        email.message("Введите корректный email."),
        unique(User::email).message("Этот email уже зарегистрирован.")
    )]
    pub email: String,
    #[validate(
        required.message("Введите пароль."),
        password.message("Пароль должен быть не короче 8 символов."),
        confirmed.message("Пароли не совпадают.")
    )]
    pub password: Password,
}

#[laravel::auth::page(login)]
pub async fn show_login() -> Page {
    inertia::render("Auth/Login", ())
}

pub async fn show_register() -> Page {
    inertia::render("Auth/Register", ())
}

pub async fn login(auth: Auth<User>, login: ValidRequest<Login>) -> laravel::Result<Redirect> {
    let limit = Limit::per_minute(5);
    let key = format!("login:{}|{}", login.email, login.request().ip());

    rate_limit::check(&key, limit).await??;

    if let Err(error) = auth
        .attempt(&login.email, &login.password)
        .remember(login.remember)
        .await
    {
        rate_limit::hit(&key, limit).await?;
        return Err(error);
    }

    rate_limit::clear(&key).await?;

    Ok(Redirect::intended(wishlists::index, ()))
}

pub async fn register(auth: Auth<User>, Valid(form): Valid<SignUp>) -> laravel::Result<Redirect> {
    let user = create!(User {
        name: &form.name,
        email: &form.email,
        password: &form.password,
    })
    .await?;

    auth.login(&user).await?;

    Ok(redirect!(wishlists::index))
}

pub async fn logout(auth: Auth<User>, inertia: Inertia) -> laravel::Result<Redirect> {
    auth.logout().await?;

    inertia.clear_history();

    Ok(redirect!(pages::home))
}
