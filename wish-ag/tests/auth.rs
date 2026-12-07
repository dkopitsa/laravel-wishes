use app::models::User;
use laravel::model::create;
use laravel::testing::prelude::*;

#[laravel::test]
async fn users_can_register_and_persist_their_session(app: Application) -> laravel::Result<()> {
    let response = app
        .post("/register")
        .form([
            ("name", "Алиса"),
            ("email", "Alice@Example.com"),
            ("password", "super-secret-123"),
            ("password_confirmation", "super-secret-123"),
        ])
        .await;

    response.assert_redirect_to("/wishlists").assert_authenticated();

    app.assert_database_has(
        "users",
        json!({
            "name": "Алиса",
            "email": "alice@example.com",
        }),
    )
    .await;

    app.get("/wishlists")
        .with_cookies_from(&response)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Wishlists/Index");

    Ok(())
}

#[laravel::test]
async fn users_can_log_in_and_return_to_shared_wishlist_redirect(app: Application) -> laravel::Result<()> {
    let user = create!(User::factory() { password: "secret-password" }).await?;

    let response = app
        .post("/login")
        .form([
            ("email", user.email.as_str()),
            ("password", "secret-password"),
            ("redirect", "/w/abc123token"),
        ])
        .await;

    response
        .assert_redirect_to("/w/abc123token")
        .assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test]
async fn login_rejects_external_open_redirect(app: Application) -> laravel::Result<()> {
    let user = create!(User::factory() { password: "secret-password" }).await?;

    app.post("/login")
        .form([
            ("email", user.email.as_str()),
            ("password", "secret-password"),
            ("redirect", "https://evil.example/phish"),
        ])
        .await
        .assert_redirect_to("/wishlists");

    Ok(())
}

#[laravel::test]
async fn login_fails_with_invalid_credentials(app: Application) -> laravel::Result<()> {
    let user = create!(User::factory() { password: "correct-password" }).await?;

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "wrong-password")])
        .await
        .assert_redirect()
        .assert_guest()
        .assert_invalid(&["email"]);

    Ok(())
}

#[laravel::test]
async fn users_can_log_out_and_lose_access_to_protected_routes(app: Application) -> laravel::Result<()> {
    let user = create!(User::factory() { password: "secret-password" }).await?;

    let login = app
        .post("/login")
        .form([("email", user.email.as_str()), ("password", "secret-password")])
        .await;

    let logout = app.post("/logout").with_cookies_from(&login).await;
    logout.assert_redirect_to("/").assert_guest();

    app.get("/wishlists")
        .with_cookies_from(&logout)
        .await
        .assert_redirect_to("/login");

    Ok(())
}
