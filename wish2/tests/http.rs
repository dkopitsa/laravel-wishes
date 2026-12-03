use laravel::Application;
use laravel::testing::{MakesHttpRequests, TestRequest, TestResponse};
use serde_json::{Value, json};
use uuid::Uuid;

const PASSWORD: &str = "correct horse battery staple";
const ACCEPT: &str = "application/json";

fn test_app(database: Option<&str>) -> Application {
    let builder = app::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_envs([
            ("APP_URL", "http://localhost"),
            ("APP_DEBUG", "false"),
            ("BCRYPT_ROUNDS", "4"),
            ("CACHE_STORE", "memory"),
            ("SESSION_ENCRYPT", "true"),
        ]);
    match database {
        Some(url) => builder.with_envs([
            ("DB_CONNECTION", "postgres"),
            ("DATABASE_URL", url),
            ("SESSION_DRIVER", "database"),
        ]),
        None => builder.with_env("SESSION_DRIVER", "memory"),
    }
    .create()
}

fn client(request: TestRequest, prior: &TestResponse) -> TestRequest {
    request.header("accept", ACCEPT).with_cookies_from(prior)
}

fn write(request: TestRequest, prior: &TestResponse) -> TestRequest {
    let data = prior.json();
    client(request, prior)
        .header("sec-fetch-site", "none")
        .header("x-csrf-token", data["csrf"].as_str().unwrap())
}

#[tokio::test]
async fn landing_serves_frontend_and_session_requires_authentication_for_writes() {
    let app = test_app(None);
    app.get("/")
        .await
        .assert_ok()
        .assert_see_html(r#"<script type="module" src="/app.js"></script>"#);
    app.get("/app.js")
        .await
        .assert_ok()
        .assert_see("function startLive");
    app.get("/gifts.webp")
        .await
        .assert_ok()
        .assert_header("content-type", "image/webp");

    let guest = app.get("/api/session").header("accept", ACCEPT).await;
    guest
        .assert_ok()
        .assert_header("cache-control", "private, no-store");
    assert_eq!(guest.json()["user"], Value::Null);
    assert!(!guest.json()["csrf"].as_str().unwrap().is_empty());
    client(app.get("/api/lists"), &guest)
        .await
        .assert_status(401);
    let reservation = format!(
        "/api/lists/{}/gifts/{}/reservation",
        Uuid::new_v4(),
        Uuid::new_v4()
    );
    write(app.put(&reservation), &guest)
        .await
        .assert_status(401);
    write(
        app.delete(format!("{reservation}/{}", Uuid::new_v4())),
        &guest,
    )
    .await
    .assert_status(401);
    app.get("/api/lists/incorrect-token")
        .header("accept", ACCEPT)
        .await
        .assert_status(404);
    write(app.post("/api/lists"), &guest)
        .json(json!({ "id": Uuid::new_v4(), "title": "Без аккаунта" }))
        .await
        .assert_status(401);
    client(app.post("/api/lists"), &guest)
        .header("sec-fetch-site", "cross-site")
        .json(json!({ "id": Uuid::new_v4(), "title": "CSRF" }))
        .await
        .assert_status(419);
}

#[tokio::test]
async fn rejects_invalid_account_fields_before_database_access() {
    let app = test_app(None);
    let guest = app.get("/api/session").await;
    write(app.post("/api/register"), &guest)
        .json(json!({ "name": " ", "email": "not-an-email", "password": PASSWORD }))
        .await
        .assert_status(422);
    write(app.post("/api/register"), &guest)
        .json(json!({ "name": "Нина", "email": "nina@example.com", "password": "short" }))
        .await
        .assert_status(422);
}

async fn register(app: &Application, name: &str) -> (String, TestResponse) {
    let email = format!("{}@example.com", Uuid::new_v4());
    let guest = app.get("/api/session").await;
    let registered = write(app.post("/api/register"), &guest)
        .json(json!({ "name": name, "email": email, "password": PASSWORD }))
        .await;
    registered.assert_ok();
    assert_eq!(registered.json()["user"]["name"], name);
    assert_ne!(guest.json()["csrf"], registered.json()["csrf"]);
    (email, registered)
}

#[tokio::test]
#[ignore = "requires a migrated PostgreSQL database at WISHLIST_TEST_DATABASE_URL"]
async fn postgres_account_list_and_concurrent_reservations() {
    let url = std::env::var("WISHLIST_TEST_DATABASE_URL").expect("set WISHLIST_TEST_DATABASE_URL");
    let app = test_app(Some(&url));

    let (email, owner) = register(&app, "Владелец").await;
    let (_, first) = register(&app, "Первый").await;
    let (_, second) = register(&app, "Второй").await;
    client(app.get("/api/session"), &owner)
        .await
        .assert_ok()
        .assert_json_path("user.name", "Владелец");

    let list = json!({ "id": Uuid::new_v4(), "title": "День рождения" });
    let made = write(app.post("/api/lists"), &owner).json(&list).await;
    made.assert_created();
    let share_token = made.json()["token"].as_str().unwrap().to_owned();
    assert_ne!(list["id"], share_token);
    write(app.post("/api/lists"), &owner)
        .json(&list)
        .await
        .assert_created()
        .assert_json_path("token", &share_token);

    let path = format!("/api/lists/{share_token}");
    let gift_id = Uuid::new_v4();
    let gift = json!({ "id": gift_id, "title": "Книга", "description": "С иллюстрациями", "price_kopecks": 150_099 });
    let gifts = format!("{path}/gifts");
    write(app.post(&gifts), &owner)
        .json(
            json!({ "id": Uuid::new_v4(), "title": "Блокнот", "image_url": "javascript:alert(1)" }),
        )
        .await
        .assert_status(422);
    for _ in 0..2 {
        write(app.post(&gifts), &owner)
            .json(&gift)
            .await
            .assert_no_content();
    }
    write(app.put(&path), &first)
        .json(json!({ "title": "Подмена" }))
        .await
        .assert_status(404);
    write(app.put(&path), &owner)
        .json(json!({ "title": "Праздник" }))
        .await
        .assert_no_content();
    let gift_path = format!("{gifts}/{gift_id}");
    write(app.put(&gift_path), &owner)
        .json(json!({ "title": "Альбом", "product_url": "https://example.com/album", "price_kopecks": 150_099 }))
        .await.assert_no_content();

    let reserve = format!("{gift_path}/reservation");
    write(app.put(&reserve), &owner).await.assert_status(403);
    let (left, right) = tokio::join!(
        write(app.put(&reserve), &first),
        write(app.put(&reserve), &second),
    );
    let (winner, loser, conflict) = if left.status().as_u16() == 204 {
        (&first, &second, right)
    } else {
        right.assert_no_content();
        (&second, &first, left)
    };
    conflict
        .assert_status(409)
        .assert_see("Этот подарок уже забронировал другой участник.");
    write(app.put(&reserve), winner).await.assert_no_content();

    let owner_view = client(app.get(&path), &owner).await.json();
    let guest_view = app.get(&path).header("accept", ACCEPT).await.json();
    let winner_view = client(app.get(&path), winner).await.json();
    let loser_view = client(app.get(&path), loser).await.json();
    assert_eq!(owner_view["list"]["title"], "Праздник");
    assert_eq!(owner_view["list"]["gifts"].as_array().unwrap().len(), 1);
    assert_eq!(owner_view["list"]["gifts"][0]["title"], "Альбом");
    for view in [&owner_view, &guest_view] {
        let gift = view["list"]["gifts"][0].as_object().unwrap();
        assert!(!gift.contains_key("availability"));
        assert!(!gift.contains_key("reservation_id"));
    }
    assert_eq!(loser_view["list"]["gifts"][0]["availability"], "taken");
    assert!(
        loser_view["list"]["gifts"][0]
            .get("reservation_id")
            .is_none()
    );
    assert_eq!(winner_view["list"]["gifts"][0]["availability"], "mine");

    let booking = winner_view["list"]["gifts"][0]["reservation_id"]
        .as_str()
        .unwrap();
    let cancel = format!("{reserve}/{booking}");
    write(app.delete(&cancel), loser).await.assert_no_content();
    client(app.get(&path), winner)
        .await
        .assert_json_path("list.gifts.0.availability", "mine");
    write(app.delete(&cancel), winner).await.assert_no_content();
    write(app.put(&reserve), winner).await.assert_no_content();
    write(app.delete(&cancel), winner).await.assert_no_content();
    client(app.get(&path), winner)
        .await
        .assert_json_path("list.gifts.0.availability", "mine");

    write(app.post("/api/logout"), &owner).await.assert_ok();
    client(app.get("/api/lists"), &owner)
        .await
        .assert_status(401);
    let guest = app.get("/api/session").await;
    let logged_in = write(app.post("/api/login"), &guest)
        .json(json!({ "email": email.to_uppercase(), "password": PASSWORD }))
        .await;
    logged_in
        .assert_ok()
        .assert_json_path("user.name", "Владелец");
    write(app.delete(&gift_path), &logged_in)
        .await
        .assert_no_content();
    write(app.delete(&path), &logged_in)
        .await
        .assert_no_content();
    app.get(&path)
        .header("accept", ACCEPT)
        .await
        .assert_status(404);
}
