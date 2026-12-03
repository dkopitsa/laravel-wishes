use laravel::auth::Auth;
use laravel::axum::Json as Input;
use laravel::hash::{self, Password};
use laravel::http::Json;
use laravel::session::Session;
use serde::{Deserialize, Serialize};

use super::{conflict, invalid, title};
use crate::{store, user::User};

#[derive(Serialize)]
pub struct Viewer {
    name: String,
}

impl From<User> for Viewer {
    fn from(user: User) -> Self {
        Self { name: user.name }
    }
}

#[derive(Serialize)]
pub struct SessionView {
    user: Option<Viewer>,
    csrf: String,
}

#[derive(Deserialize)]
pub struct Credentials {
    email: String,
    password: String,
}

#[derive(Deserialize)]
pub struct SignUp {
    name: String,
    #[serde(flatten)]
    credentials: Credentials,
}

impl Credentials {
    fn checked(self, minimum: usize) -> laravel::Result<(String, Password)> {
        let email = self.email.trim().to_ascii_lowercase();
        if email.len() > 254 || !email_address::EmailAddress::is_valid(&email) {
            return Err(invalid("Введите корректный адрес электронной почты."));
        }
        if self.password.chars().count() < minimum
            || self.password.len() > 72
            || self.password.contains('\0')
        {
            return Err(invalid(if minimum > 1 {
                "Пароль должен содержать минимум 12 символов и занимать до 72 байт."
            } else {
                "Проверьте пароль."
            }));
        }
        Ok((email, Password::from(self.password)))
    }
}

fn snapshot(session: &Session, user: Option<User>) -> laravel::Result<Json<SessionView>> {
    Ok(Json(SessionView {
        user: user.map(Viewer::from),
        csrf: session.token(),
    }))
}

pub async fn session(auth: Auth<User>, session: Session) -> laravel::Result<Json<SessionView>> {
    snapshot(&session, auth.user().await?)
}

pub async fn register(
    auth: Auth<User>,
    session: Session,
    Input(input): Input<SignUp>,
) -> laravel::Result<Json<SessionView>> {
    let name = title(input.name, 80)?;
    let (email, password) = input.credentials.checked(12)?;
    let password = hash::make(&password).await?;
    let Some(user) = store::create_user(name, email, password).await? else {
        return Err(conflict("Этот адрес уже используется. Войдите в аккаунт."));
    };
    auth.login(&user).await?;
    snapshot(&session, Some(user))
}

pub async fn login(
    auth: Auth<User>,
    session: Session,
    Input(input): Input<Credentials>,
) -> laravel::Result<Json<SessionView>> {
    let (email, password) = input.checked(1)?;
    let user = auth.attempt(&email, &password).await?;
    snapshot(&session, Some(user))
}

pub async fn logout(auth: Auth<User>, session: Session) -> laravel::Result<Json<SessionView>> {
    auth.logout().await?;
    snapshot(&session, None)
}
