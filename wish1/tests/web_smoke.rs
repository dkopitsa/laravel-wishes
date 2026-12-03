use laravel::testing::prelude::*;

fn app_for_test() -> Application {
    app::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_envs([
            ("CACHE_STORE", "memory"),
            ("SESSION_DRIVER", "memory"),
            ("SESSION_SECURE_COOKIE", "false"),
        ])
        .create()
}

#[laravel::test(app = app_for_test)]
async fn serves_the_browser_shell_and_assets(app: Application) {
    for path in ["/", "/s/b6cedb17-7389-404a-919f-64af43ca86ca"] {
        app.get(path)
            .await
            .assert_ok()
            .assert_header("referrer-policy", "no-referrer")
            .assert_header("cache-control", "no-store")
            .assert_see("Juno");
    }

    app.get("/assets/app.js")
        .await
        .assert_ok()
        .assert_header("content-type", "text/javascript; charset=utf-8");
}

#[laravel::test(app = app_for_test)]
async fn enforces_session_and_validates_signup_for_guests(app: Application) {
    let session = app.get("/api/session").await;
    session
        .assert_ok()
        .assert_json(json!({ "user": null }))
        .assert_header("cache-control", "private, no-store");

    app.get("/api/lists")
        .header("Accept", "application/json")
        .with_cookies_from(&session)
        .await
        .assert_status(401);

    let invalid_signup = json!({
        "name": "Пользователь",
        "email": "friend@example.test",
        "password": "short",
    });

    app.post("/api/register")
        .with_cookies_from(&session)
        .header("Sec-Fetch-Site", "cross-site")
        .json(&invalid_signup)
        .await
        .assert_status(419);

    let token = session
        .cookie("XSRF-TOKEN")
        .expect("the session supplies a CSRF token");
    app.post("/api/register")
        .with_cookies_from(&session)
        .header("Sec-Fetch-Site", "none")
        .header("X-CSRF-TOKEN", token)
        .json(&invalid_signup)
        .await
        .assert_status(422)
        .assert_json(json!({ "message": "Пароль должен содержать от 12 символов и занимать не более 72 байт." }));
}
