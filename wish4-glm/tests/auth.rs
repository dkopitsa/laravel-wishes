#[allow(dead_code)]
#[path = "common/mod.rs"]
mod common;

use app::models::User;
use laravel::hash;
use laravel::model::create;
use laravel::testing::prelude::*;

const EMAIL: &str = "taylor@example.com";
const PASSWORD: &str = "secret123";

fn sign_up(email: &str, password: &str, confirmation: &str) -> [(&'static str, String); 4] {
    [
        ("name", "Тейлор".to_owned()),
        ("email", email.to_owned()),
        ("password", password.to_owned()),
        ("password_confirmation", confirmation.to_owned()),
    ]
}

fn credentials(email: &str, password: &str) -> [(&'static str, String); 2] {
    [("email", email.to_owned()), ("password", password.to_owned())]
}

#[laravel::test]
async fn a_visitor_signs_up_and_lands_on_their_wishlists(app: Application) -> laravel::Result<()> {
    app.post("/register")
        .form(sign_up(EMAIL, PASSWORD, PASSWORD))
        .await
        .assert_redirect_to("/wishlists")
        .assert_authenticated();

    let user = User::first_where(User::email.eq(EMAIL)).await?.unwrap();

    assert!(hash::check(PASSWORD, &user.password).await);

    Ok(())
}

#[laravel::test]
async fn sign_up_rejects_bad_input(app: Application) {
    app.post("/register")
        .form(sign_up("taylor", "secret123", "secret123"))
        .from("/register")
        .await
        .assert_redirect_back_with_errors(&["email"])
        .assert_guest();

    app.post("/register")
        .form(sign_up(EMAIL, "short", "short"))
        .from("/register")
        .await
        .assert_redirect_back_with_errors(&["password"])
        .assert_guest();

    app.post("/register")
        .form(sign_up(EMAIL, PASSWORD, "another"))
        .from("/register")
        .await
        .assert_redirect_back_with_errors(&["password"])
        .assert_guest();
}

#[laravel::test]
async fn an_email_can_be_registered_once(app: Application) -> laravel::Result<()> {
    create!(User::factory() { email: EMAIL }).await?;

    app.post("/register")
        .form(sign_up(EMAIL, PASSWORD, PASSWORD))
        .from("/register")
        .await
        .assert_redirect_back_with_errors(&["email"])
        .assert_guest();

    app.assert_database_count("users", 1).await;

    Ok(())
}

#[laravel::test]
async fn a_user_logs_in_with_their_credentials(app: Application) -> laravel::Result<()> {
    let user = create!(User::factory() { email: EMAIL, password: PASSWORD }).await?;

    app.post("/login")
        .form(credentials(EMAIL, PASSWORD))
        .await
        .assert_redirect_to("/wishlists")
        .assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test]
async fn a_wrong_password_is_rejected_without_a_hint(app: Application) -> laravel::Result<()> {
    create!(User::factory() { email: EMAIL, password: PASSWORD }).await?;

    let response = app
        .post("/login")
        .form(credentials(EMAIL, "wrong-password"))
        .from("/login")
        .await;

    response
        .assert_redirect_back_with_errors(&["email"])
        .assert_guest()
        .assert_session_missing_input("password");

    Ok(())
}

#[laravel::test]
async fn repeated_failures_are_rate_limited(app: Application) -> laravel::Result<()> {
    create!(User::factory() { email: EMAIL, password: PASSWORD }).await?;

    for _ in 0..5 {
        app.post("/login")
            .form(credentials(EMAIL, "wrong-password"))
            .await
            .assert_redirect();
    }

    // Шестая попытка с тем же адресом не доходит до проверки пароля...
    app.post("/login")
        .form(credentials(EMAIL, PASSWORD))
        .await
        .assert_too_many_requests()
        .assert_guest();

    Ok(())
}

#[laravel::test]
async fn login_returns_the_user_to_the_page_they_wanted(app: Application) -> laravel::Result<()> {
    let user = create!(User::factory() { email: EMAIL, password: PASSWORD }).await?;
    let wishlist = common::wishlist_of(&user).await?;
    let page = format!("/wishlists/{}", wishlist.id);

    // Сессия «запомнить намерение» хранится в cookie ответа с перенаправлением...
    let redirected = app.get(&page).await;

    redirected.assert_redirect_to("/login");

    app.post("/login")
        .form(credentials(EMAIL, PASSWORD))
        .with_cookies_from(&redirected)
        .await
        .assert_redirect_to(&page);

    Ok(())
}

#[laravel::test]
async fn logging_out_ends_the_session(app: Application) -> laravel::Result<()> {
    create!(User::factory() { email: EMAIL, password: PASSWORD }).await?;

    let login = app.post("/login").form(credentials(EMAIL, PASSWORD)).await;

    app.post("/logout")
        .with_cookies_from(&login)
        .await
        .assert_redirect_to("/")
        .assert_guest();

    app.get("/wishlists")
        .with_cookies_from(&login)
        .await
        .assert_redirect_to("/login");

    Ok(())
}

#[laravel::test]
async fn guests_are_asked_to_sign_in_for_private_pages(app: Application) {
    app.get("/wishlists").await.assert_redirect_to("/login");
    app.post("/logout").await.assert_redirect_to("/login");
}

#[laravel::test]
async fn a_signed_in_user_is_sent_away_from_the_login_and_register_pages(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.get("/login")
        .acting_as(&user)
        .await
        .assert_redirect_to("/wishlists");
    app.get("/register")
        .acting_as(&user)
        .await
        .assert_redirect_to("/wishlists");

    Ok(())
}

#[laravel::test]
async fn the_home_page_welcomes_guests_and_redirects_users_to_their_wishlists(app: Application) -> laravel::Result<()> {
    app.get("/").await.assert_ok().assert_inertia().component("Welcome");

    let user = User::factory().create().await?;

    app.get("/").acting_as(&user).await.assert_redirect_to("/wishlists");

    Ok(())
}
