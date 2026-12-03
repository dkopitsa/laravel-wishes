use crate::models::User;
use laravel::{auth::Auth, hash::Password, model::create, prelude::*};
#[laravel::input]
#[validate(anyone)]
pub struct Credentials {
    #[transform(lowercase)]
    #[validate(required, email, max_length(254))]
    email: String,
    #[validate(required)]
    password: Password,
}
#[laravel::input]
#[validate(anyone)]
pub struct Registration {
    #[transform(lowercase)]
    #[validate(required, email, max_length(254), unique(User::email))]
    email: String,
    #[validate(required, min_length(12), max_length(72))]
    password: Password,
}
pub async fn register(auth: Auth<User>, Valid(form): Valid<Registration>) -> laravel::Result<()> {
    let user = create!(User {
        name: &form.email,
        email: &form.email,
        password: &form.password
    })
    .await?;
    auth.login(&user).await?;
    Ok(())
}
pub async fn login(auth: Auth<User>, form: Valid<Credentials>) -> laravel::Result<()> {
    auth.attempt(&form.email, &form.password).await?;
    Ok(())
}
pub async fn logout(auth: Auth<User>) -> laravel::Result<()> {
    auth.logout().await?;
    Ok(())
}
