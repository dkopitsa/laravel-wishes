use laravel::{auth::Auth, db, hash::Password, model::create, prelude::*};
use serde::Deserialize;
use serde_json::{Value, json};

use super::{ApiError, ApiResult, clipped_text, json_response, read_json};
use crate::user::User;

const MAX_PASSWORD_BYTES: usize = 72;

#[derive(Deserialize)]
pub struct Credentials {
    email: String,
    password: Password,
}

#[derive(Deserialize)]
pub struct Registration {
    name: String,
    #[serde(flatten)]
    credentials: Credentials,
}

impl Credentials {
    fn validate(self) -> ApiResult<Self> {
        let email = self.email.trim().to_ascii_lowercase();
        let valid_email = email.split_once('@').is_some_and(|(local, domain)| {
            !local.is_empty()
                && local.len() <= 64
                && domain.contains('.')
                && domain.split('.').all(|label| {
                    !label.is_empty()
                        && label.len() <= 63
                        && !label.starts_with('-')
                        && !label.ends_with('-')
                        && label
                            .bytes()
                            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
                })
                && local
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b".!#$%&'*+-/=?^_`{|}~".contains(&b))
                && !local.starts_with('.')
                && !local.ends_with('.')
                && !local.contains("..")
        });
        if email.len() > 254 || !valid_email {
            return Err(ApiError::invalid("Проверьте адрес электронной почты."));
        }
        let password = self.password.as_str();
        if password.chars().count() < 12
            || password.len() > MAX_PASSWORD_BYTES
            || password.contains('\0')
        {
            return Err(ApiError::invalid(
                "Пароль должен содержать от 12 символов и занимать не более 72 байт.",
            ));
        }
        Ok(Self {
            email,
            password: self.password,
        })
    }
}

pub async fn actor(auth: &Auth<User>) -> ApiResult<i64> {
    auth.id().await?.ok_or_else(ApiError::unauthorized)
}

fn profile(user: Option<&User>) -> Value {
    json!({ "user": user.map(|user| json!({ "id": user.id.to_string(), "name": user.name })) })
}

pub async fn session(auth: Auth<User>) -> ApiResult<Response> {
    let user = auth.user().await?;
    Ok(json_response(StatusCode::OK, profile(user.as_ref())))
}

pub async fn register(auth: Auth<User>, request: Request) -> ApiResult<Response> {
    let form: Registration = read_json(&request)?;
    let name = clipped_text(form.name, 1, 80, "Введите имя длиной до 80 символов.")?;
    let credentials = form.credentials.validate()?;
    let user = create!(User {
        name: name.as_str(),
        email: credentials.email.as_str(),
        password: &credentials.password,
    })
    .await
    .map_err(|error| {
        if db::is_unique_violation(&error) {
            ApiError::conflict("Этот адрес уже используется. Войдите в аккаунт.")
        } else {
            ApiError::internal(error)
        }
    })?;
    auth.login(&user).await?;
    Ok(json_response(StatusCode::CREATED, profile(Some(&user))))
}

pub async fn login(auth: Auth<User>, request: Request) -> ApiResult<Response> {
    let credentials: Credentials = read_json(&request)?;
    let credentials = credentials.validate()?;
    let user = auth
        .validate(credentials.email.as_str(), &credentials.password)
        .await?
        .ok_or(ApiError(
            StatusCode::UNAUTHORIZED,
            "Неверная почта или пароль.",
        ))?;
    auth.login(&user).await?;
    Ok(json_response(StatusCode::OK, profile(Some(&user))))
}

pub async fn logout(auth: Auth<User>) -> ApiResult<Response> {
    auth.logout().await?;
    Ok(json_response(StatusCode::OK, profile(None)))
}
