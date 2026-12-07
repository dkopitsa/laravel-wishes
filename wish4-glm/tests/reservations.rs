#[allow(dead_code)]
#[path = "common/mod.rs"]
mod common;

use app::events::{ReservationsChanged, WishlistChanged};
use app::models::{GiftAlreadyReserved, Reservation, Wishlist};
use laravel::broadcast;
use laravel::db;
use laravel::model::create;
use laravel::testing::prelude::*;

use common::*;

const CONFLICT: &str = "Кто-то уже забронировал этот подарок. Обновите список и выберите другой.";

fn toast(kind: &str, message: &str) -> serde_json::Value {
    json!({ "kind": kind, "message": message })
}

fn channel(wishlist: &Wishlist) -> String {
    format!("private-{}", reservations_channel(wishlist))
}

#[laravel::test]
async fn guests_are_asked_to_sign_in_before_booking(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let wishlist = wishlist_of(&owner).await?;
    let gift = gift_on(&wishlist, "Лампа").await?;

    app.post(reservation_path(&wishlist, &gift))
        .from(&share_path(&wishlist))
        .await
        .assert_redirect_to("/login");

    app.assert_database_empty("reservations").await;

    Ok(())
}

#[laravel::test]
async fn a_user_books_a_gift_of_someone_elses_list(app: Application) -> laravel::Result<()> {
    let broadcasts = broadcast::fake();
    let owner = user_named("Анна").await?;
    let friend = user_named("Борис").await?;
    let taker = user_named("Виктор").await?;
    let wishlist = wishlist_of(&owner).await?;
    let gift = gift_on(&wishlist, "Лампа").await?;
    let page = share_path(&wishlist);

    app.post(reservation_path(&wishlist, &gift))
        .acting_as(&friend)
        .from(&page)
        .await
        .assert_redirect_back_without_errors()
        .assert_session_has("toast", toast("success", "Подарок забронирован за вами."));

    app.assert_database_has("reservations", json!({ "gift_id": gift.id, "user_id": friend.id }))
        .await;

    app.get(&page)
        .acting_as(&friend)
        .await
        .assert_ok()
        .assert_inertia()
        .first("gifts", |item| {
            item.equals("id", gift.id).equals("reservation", "mine").etc()
        });

    app.get(&page)
        .acting_as(&taker)
        .await
        .assert_ok()
        .assert_inertia()
        .first("gifts", |item| item.equals("reservation", "taken").etc());

    app.get(owner_path(&wishlist))
        .acting_as(&owner)
        .await
        .assert_ok()
        .assert_inertia()
        .first("gifts", |item| item.missing("reservation").etc());

    // О брони узнают все, кроме владельца: событие уходит только в канал броней...
    broadcasts.assert_broadcasted_where::<ReservationsChanged>(|event| {
        event.channels == [channel(&wishlist).as_str()] && event.payload == json!({})
    });
    broadcasts.assert_not_broadcasted::<WishlistChanged>();

    Ok(())
}

#[laravel::test]
async fn booking_the_same_gift_twice_is_harmless(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let friend = user_named("Борис").await?;
    let wishlist = wishlist_of(&owner).await?;
    let gift = gift_on(&wishlist, "Лампа").await?;
    let path = reservation_path(&wishlist, &gift);

    app.post(&path).acting_as(&friend).from("/").await.assert_redirect();
    app.post(&path)
        .acting_as(&friend)
        .from("/")
        .await
        .assert_redirect_back_without_errors()
        .assert_session_has("toast", toast("info", "Вы уже забронировали этот подарок."));

    app.assert_database_count("reservations", 1).await;

    Ok(())
}

#[laravel::test]
async fn the_second_user_learns_about_the_conflict(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let friend = user_named("Борис").await?;
    let rival = user_named("Виктор").await?;
    let wishlist = wishlist_of(&owner).await?;
    let gift = gift_on(&wishlist, "Лампа").await?;
    let path = reservation_path(&wishlist, &gift);
    let page = share_path(&wishlist);

    app.post(&path).acting_as(&friend).from(&page).await.assert_redirect();

    // Форма в браузере возвращает пользователя к списку с объяснением...
    app.post(&path)
        .acting_as(&rival)
        .from(&page)
        .await
        .assert_redirect_back()
        .assert_session_has("toast", toast("error", CONFLICT));

    // ...а API-клиент получает 409 Conflict.
    app.post(&path)
        .acting_as(&rival)
        .header("accept", "application/json")
        .await
        .assert_status(409)
        .assert_error::<GiftAlreadyReserved>()
        .assert_json(json!({ "message": CONFLICT }));

    app.assert_database_has("reservations", json!({ "gift_id": gift.id, "user_id": friend.id }))
        .await;

    Ok(())
}

#[laravel::test]
async fn the_owner_cannot_book_their_own_gift(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let wishlist = wishlist_of(&owner).await?;
    let gift = gift_on(&wishlist, "Лампа").await?;
    let page = owner_path(&wishlist);
    let version = app.get("/").await.assert_inertia().page().version.clone();

    app.post(reservation_path(&wishlist, &gift))
        .acting_as(&owner)
        .header("x-inertia", "true")
        .header("x-inertia-version", &version)
        .from(&page)
        .await
        .assert_redirect_back()
        .assert_session_has(
            "toast",
            toast(
                "error",
                "Владелец списка не может бронировать подарки из собственного списка.",
            ),
        );

    app.delete(reservation_path(&wishlist, &gift))
        .acting_as(&owner)
        .header("x-inertia", "true")
        .header("x-inertia-version", &version)
        .from(&page)
        .await
        .assert_redirect_back()
        .assert_session_has(
            "toast",
            toast("error", "У владельца списка нет броней на подарки из него."),
        );

    app.assert_database_empty("reservations").await;

    Ok(())
}

#[laravel::test]
async fn a_user_cancels_their_own_reservation_only(app: Application) -> laravel::Result<()> {
    let broadcasts = broadcast::fake();
    let owner = user_named("Анна").await?;
    let friend = user_named("Борис").await?;
    let rival = user_named("Виктор").await?;
    let wishlist = wishlist_of(&owner).await?;
    let gift = gift_on(&wishlist, "Лампа").await?;
    let path = reservation_path(&wishlist, &gift);
    let page = share_path(&wishlist);

    app.post(&path).acting_as(&friend).from(&page).await.assert_redirect();

    // Чужую бронь снять нельзя: запрос затрагивает только запись самого пользователя.
    app.delete(&path)
        .acting_as(&rival)
        .from(&page)
        .await
        .assert_redirect_back()
        .assert_session_has("toast", toast("info", "У вас нет брони на этот подарок."));

    app.assert_database_count("reservations", 1).await;

    app.delete(&path)
        .acting_as(&friend)
        .from(&page)
        .await
        .assert_redirect_back_without_errors()
        .assert_session_has("toast", toast("success", "Бронь снята, подарок снова доступен."));

    app.assert_database_empty("reservations").await;

    // Повторное снятие (например, после потери ответа) — не ошибка.
    app.delete(&path)
        .acting_as(&friend)
        .from(&page)
        .await
        .assert_redirect_back()
        .assert_session_has("toast", toast("info", "У вас нет брони на этот подарок."));

    app.get(&page)
        .acting_as(&friend)
        .await
        .assert_ok()
        .assert_inertia()
        .first("gifts", |item| item.equals("reservation", "available").etc());

    broadcasts.assert_broadcasted_times::<ReservationsChanged>(2);

    Ok(())
}

#[laravel::test]
async fn simultaneous_bookings_leave_exactly_one_winner(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let slowpoke = user_named("Борис").await?;
    let lucky = user_named("Виктор").await?;
    let wishlist = wishlist_of(&owner).await?;
    let gift = gift_on(&wishlist, "Лампа").await?;
    let path = reservation_path(&wishlist, &gift);
    let page = share_path(&wishlist);

    let (first, second) = tokio::join!(
        app.post(&path).acting_as(&lucky).from(&page),
        app.post(&path).acting_as(&slowpoke).from(&page),
    );

    let kinds = [first, second].map(|response| {
        response
            .session("toast.kind")
            .and_then(serde_json::Value::as_str)
            .unwrap_or("нет уведомления")
            .to_owned()
    });

    assert!(
        kinds.iter().any(|kind| kind == "success") && kinds.iter().any(|kind| kind == "error"),
        "одна попытка должна удаться, вторая — получить отказ: {kinds:?}"
    );
    app.assert_database_count("reservations", 1).await;

    Ok(())
}

#[laravel::test]
async fn the_database_refuses_a_second_reservation_for_a_gift(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let friend = user_named("Борис").await?;
    let taker = user_named("Виктор").await?;
    let wishlist = wishlist_of(&owner).await?;
    let gift = gift_on(&wishlist, "Лампа").await?;

    create!(Reservation {
        gift: &gift,
        user: &friend
    })
    .await?;

    let error = create!(Reservation {
        gift: &gift,
        user: &taker
    })
    .await
    .unwrap_err();

    assert!(db::is_unique_violation(&error));
    assert!(!Reservation::place(&gift, &friend).await?);
    assert!(
        Reservation::place(&gift, &taker)
            .await
            .is_err_and(|error| error.is::<GiftAlreadyReserved>())
    );
    app.assert_database_count("reservations", 1).await;

    Ok(())
}

#[laravel::test(app = realtime_app)]
async fn only_non_owners_may_subscribe_to_the_reservations_channel(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let friend = user_named("Борис").await?;
    let wishlist = wishlist_of(&owner).await?;
    let reservations = format!("private-{}", reservations_channel(&wishlist));
    let content = format!("private-{}", share_channel(&wishlist));
    let subscribe = |channel: &str| {
        [
            ("socket_id", "123.456".to_owned()),
            ("channel_name", channel.to_owned()),
        ]
    };

    let granted = app
        .post("/broadcasting/auth")
        .acting_as(&owner)
        .form(subscribe(&content))
        .await;

    granted.assert_ok();
    assert!(
        granted.json()["auth"]
            .as_str()
            .is_some_and(|auth| auth.starts_with("test:"))
    );
    app.post("/broadcasting/auth")
        .acting_as(&owner)
        .form(subscribe(&reservations))
        .await
        .assert_forbidden();

    app.post("/broadcasting/auth")
        .acting_as(&friend)
        .form(subscribe(&reservations))
        .await
        .assert_ok();
    app.post("/broadcasting/auth")
        .form(subscribe(&content))
        .await
        .assert_ok();
    app.post("/broadcasting/auth")
        .form(subscribe("private-wishlists.unknown"))
        .await
        .assert_forbidden();
    app.post("/broadcasting/auth")
        .form(subscribe("private-wishlists.unknown.reservations"))
        .await
        .assert_forbidden();

    Ok(())
}
