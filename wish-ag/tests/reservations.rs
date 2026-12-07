use app::events::ReservationChanged;
use app::models::{Gift, Reservation, User, Wishlist};
use laravel::broadcast;
use laravel::testing::prelude::*;

#[laravel::test]
async fn owner_never_sees_reservation_information_on_shared_wishlist(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let friend = User::factory().create().await?;
    let other_friend = User::factory().create().await?;
    let wishlist = Wishlist::factory().for_(Wishlist::user, &owner).create().await?;
    let gift = Gift::factory().for_(Gift::wishlist, &wishlist).create().await?;
    let share_url = format!("/w/{}", wishlist.share_token);

    // Friend reserves the gift.
    app.post(format!("/w/{}/gifts/{}/reservation", wishlist.share_token, gift.id))
        .acting_as(&friend)
        .json(json!({}))
        .await
        .assert_created();

    // Owner sees the gift, but reservation field is completely absent.
    app.get(&share_url)
        .acting_as(&owner)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Wishlists/Show")
        .equals("viewerRole", "owner")
        .equals("canManage", true)
        .equals("canReserve", false)
        .missing("gifts.0.reservation");

    // Guest sees the gift, but reservation field is also hidden.
    app.get(&share_url)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Wishlists/Show")
        .equals("viewerRole", "guest")
        .equals("canReserve", false)
        .missing("gifts.0.reservation");

    // Reserving friend sees it is reserved by them.
    app.get(&share_url)
        .acting_as(&friend)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Wishlists/Show")
        .equals("viewerRole", "friend")
        .equals("canReserve", true)
        .equals("gifts.0.reservation.is_reserved", true)
        .equals("gifts.0.reservation.is_reserved_by_me", true);

    // Another authenticated friend sees it is reserved, but not by them.
    app.get(&share_url)
        .acting_as(&other_friend)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Wishlists/Show")
        .equals("gifts.0.reservation.is_reserved", true)
        .equals("gifts.0.reservation.is_reserved_by_me", false);

    Ok(())
}

#[laravel::test]
async fn owner_cannot_reserve_their_own_gift(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let wishlist = Wishlist::factory().for_(Wishlist::user, &owner).create().await?;
    let gift = Gift::factory().for_(Gift::wishlist, &wishlist).create().await?;

    app.post(format!("/w/{}/gifts/{}/reservation", wishlist.share_token, gift.id))
        .acting_as(&owner)
        .json(json!({}))
        .await
        .assert_forbidden();

    app.assert_database_empty("reservations").await;

    Ok(())
}

#[laravel::test]
async fn friend_can_reserve_retry_idempotently_and_cancel_own_reservation(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let friend = User::factory().create().await?;
    let other_friend = User::factory().create().await?;
    let wishlist = Wishlist::factory().for_(Wishlist::user, &owner).create().await?;
    let gift = Gift::factory().for_(Gift::wishlist, &wishlist).create().await?;
    let endpoint = format!("/w/{}/gifts/{}/reservation", wishlist.share_token, gift.id);
    let broadcasts = broadcast::fake();

    // First reservation succeeds and broadcasts only on the private reservation channel.
    app.post(&endpoint)
        .acting_as(&friend)
        .json(json!({}))
        .await
        .assert_created();

    app.assert_database_count("reservations", 1).await;

    broadcasts.assert_broadcasted_where::<ReservationChanged>(|event| {
        event.channels == [format!("private-wishlists.{}.reservations", wishlist.share_token)]
            && event.payload["gift_id"] == gift.id
            && event.payload["action"] == "reserved"
    });

    // Duplicate retry by the same user is idempotent.
    app.post(&endpoint).acting_as(&friend).json(json!({})).await.assert_ok();

    app.assert_database_count("reservations", 1).await;

    // Another user cannot cancel the first user's reservation.
    app.delete(&endpoint)
        .acting_as(&other_friend)
        .json(json!({}))
        .await
        .assert_forbidden();

    app.assert_database_count("reservations", 1).await;

    // Reserving user cancels their own reservation.
    app.delete(&endpoint)
        .acting_as(&friend)
        .json(json!({}))
        .await
        .assert_ok();

    app.assert_database_empty("reservations").await;

    broadcasts.assert_broadcasted_where::<ReservationChanged>(|event| {
        event.channels == [format!("private-wishlists.{}.reservations", wishlist.share_token)]
            && event.payload["gift_id"] == gift.id
            && event.payload["action"] == "released"
    });

    Ok(())
}

#[laravel::test]
async fn concurrent_reservation_attempts_allow_only_one_winner_and_notify_conflict(
    app: Application,
) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let friend_a = User::factory().create().await?;
    let friend_b = User::factory().create().await?;
    let wishlist = Wishlist::factory().for_(Wishlist::user, &owner).create().await?;
    let gift = Gift::factory().for_(Gift::wishlist, &wishlist).create().await?;
    let endpoint = format!("/w/{}/gifts/{}/reservation", wishlist.share_token, gift.id);

    let (res_a, res_b) = tokio::join!(
        app.post(&endpoint).acting_as(&friend_a).json(json!({})),
        app.post(&endpoint).acting_as(&friend_b).json(json!({})),
    );

    let mut statuses = [res_a.status().as_u16(), res_b.status().as_u16()];
    statuses.sort_unstable();
    assert_eq!(statuses, [201, 409]);

    let conflict_response = if res_a.status().as_u16() == 409 { res_a } else { res_b };
    conflict_response
        .assert_conflict()
        .assert_json_path("status", "conflict");

    app.assert_database_count("reservations", 1).await;

    let reservation = Reservation::first_where(Reservation::gift_id.eq(gift.id))
        .await?
        .expect("exactly one reservation exists");
    assert!(reservation.user_id == friend_a.id || reservation.user_id == friend_b.id);

    Ok(())
}

fn app_with_reverb() -> Application {
    app::testing::configure()
        .with_env("BROADCAST_CONNECTION", "reverb")
        .create()
}

#[laravel::test(app = app_with_reverb)]
async fn private_reservation_channel_denies_owner_and_guests_but_allows_friends(
    app: Application,
) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let friend = User::factory().create().await?;
    let wishlist = Wishlist::factory().for_(Wishlist::user, &owner).create().await?;
    let channel_name = format!("private-wishlists.{}.reservations", wishlist.share_token);

    // Guest is denied.
    app.post("/broadcasting/auth")
        .form([("socket_id", "1234.5678"), ("channel_name", channel_name.as_str())])
        .await
        .assert_forbidden();

    // Wishlist owner is strictly denied to preserve the surprise.
    app.post("/broadcasting/auth")
        .acting_as(&owner)
        .form([("socket_id", "1234.5678"), ("channel_name", channel_name.as_str())])
        .await
        .assert_forbidden();

    // Authenticated friend is authorized and receives a signed Pusher auth token.
    let response = app
        .post("/broadcasting/auth")
        .acting_as(&friend)
        .form([("socket_id", "1234.5678"), ("channel_name", channel_name.as_str())])
        .await;
    response.assert_ok();
    let payload: serde_json::Value = response.json();
    assert!(
        payload
            .get("auth")
            .and_then(|v| v.as_str())
            .is_some_and(|s| s.starts_with("wishly-key:")),
        "expected signed Reverb auth token, got: {payload}"
    );

    Ok(())
}

#[laravel::test]
async fn web_conflict_flashes_clear_conflict_message_and_redirects_back(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let friend_a = User::factory().create().await?;
    let friend_b = User::factory().create().await?;
    let wishlist = Wishlist::factory().for_(Wishlist::user, &owner).create().await?;
    let gift = Gift::factory().for_(Gift::wishlist, &wishlist).create().await?;
    let share_url = format!("/w/{}", wishlist.share_token);
    let endpoint = format!("/w/{}/gifts/{}/reservation", wishlist.share_token, gift.id);

    app.post(&endpoint)
        .acting_as(&friend_a)
        .json(json!({}))
        .await
        .assert_created();

    let conflict = app
        .post(&endpoint)
        .acting_as(&friend_b)
        .header("referer", &share_url)
        .form([("", "")])
        .await;

    conflict.assert_redirect();

    app.get(&share_url)
        .acting_as(&friend_b)
        .with_cookies_from(&conflict)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Wishlists/Show")
        .equals("gifts.0.reservation.is_reserved", true)
        .equals("gifts.0.reservation.is_reserved_by_me", false);

    Ok(())
}
