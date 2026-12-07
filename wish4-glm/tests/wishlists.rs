#[allow(dead_code)]
#[path = "common/mod.rs"]
mod common;

use app::models::{Gift, Reservation, Wishlist};
use laravel::model::create;
use laravel::testing::prelude::*;

use common::*;

/// Каналы и события, на которые подписан реквизит страницы.
fn listeners(page: laravel::inertia::AssertablePage, prop: &str) -> Vec<(String, Vec<String>)> {
    page.page().metadata.live_props[prop]
        .listeners
        .iter()
        .map(|listener| (listener.channel.name.clone(), listener.events.clone()))
        .collect()
}

#[laravel::test]
async fn the_index_lists_only_the_users_own_wishlists_with_gift_counts(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let other = user_named("Борис").await?;
    let mine = wishlist_of(&owner).await?;

    Gift::factory().for_(Gift::wishlist, &mine).count(2).create().await?;
    wishlist_of(&other).await?;

    app.get("/wishlists")
        .acting_as(&owner)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Wishlists/Index")
        .has_count("wishlists", 1)
        .first("wishlists", |wishlist| {
            wishlist
                .equals("id", mine.id)
                .equals("gifts_count", 2)
                .satisfies("share_url", |url: String| url.ends_with(&mine.share_token))
                .etc()
        })
        .satisfies("realtime", |enabled: bool| !enabled);

    Ok(())
}

#[laravel::test]
async fn a_user_creates_a_wishlist_and_opens_its_page(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;

    let created = app
        .post("/wishlists")
        .acting_as(&owner)
        .form([
            ("title", "День рождения"),
            ("description", "В субботу"),
            ("currency", "RUB"),
        ])
        .from("/wishlists")
        .await;

    let wishlist = Wishlist::first_where(Wishlist::title.eq("День рождения"))
        .await?
        .unwrap();

    created
        .assert_redirect_to(owner_path(&wishlist))
        .assert_session_has("toast", json!({ "kind": "success", "message": "Список создан." }));

    assert_eq!(wishlist.user_id, owner.id);
    assert_eq!(wishlist.share_token.len(), 32);

    Ok(())
}
#[laravel::test]
async fn a_wishlist_needs_a_title_and_a_currency_code(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;

    app.post("/wishlists")
        .acting_as(&owner)
        .form([("title", ""), ("currency", "ruble")])
        .from("/wishlists")
        .await
        .assert_redirect_back_with_errors(&["title", "currency"]);

    app.post("/wishlists")
        .acting_as(&owner)
        .form([("title", "x".repeat(101)), ("currency", "RUB".to_owned())])
        .from("/wishlists")
        .await
        .assert_invalid(&["title"])
        .assert_valid(&["currency"]);

    app.assert_database_count("wishlists", 0).await;

    Ok(())
}

#[laravel::test]
async fn the_owner_edits_and_deletes_their_wishlist(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let other = user_named("Борис").await?;
    let wishlist = wishlist_of(&owner).await?;
    let path = owner_path(&wishlist);

    app.put(&path)
        .acting_as(&owner)
        .form([("title", "Новый год"), ("description", ""), ("currency", "USD")])
        .from(&path)
        .await
        .assert_redirect_back_without_errors();

    let wishlist = Wishlist::find_or_fail(wishlist.id).await?;

    assert_eq!(wishlist.title, "Новый год");
    assert_eq!(wishlist.description, None::<String>);
    assert_eq!(wishlist.currency, "USD");

    app.delete(&path).acting_as(&other).from(&path).await.assert_not_found();
    app.delete(&path)
        .acting_as(&owner)
        .from(&path)
        .await
        .assert_redirect_to("/wishlists");
    app.assert_model_missing(&wishlist).await;

    Ok(())
}

#[laravel::test]
async fn deleting_a_wishlist_removes_its_gifts_and_reservations(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let friend = user_named("Борис").await?;
    let wishlist = wishlist_of(&owner).await?;
    let gift = gift_on(&wishlist, "Лампа").await?;

    create!(Reservation {
        gift: &gift,
        user: &friend
    })
    .await?;

    app.delete(owner_path(&wishlist))
        .acting_as(&owner)
        .from("/")
        .await
        .assert_redirect();

    app.assert_database_empty("reservations").await;
    app.assert_database_empty("gifts").await;
    app.assert_database_empty("wishlists").await;

    Ok(())
}

#[laravel::test]
async fn nobody_but_the_owner_opens_the_list_by_id(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let other = user_named("Борис").await?;
    let wishlist = wishlist_of(&owner).await?;
    let path = owner_path(&wishlist);

    // Чужой и несуществующий списки отвечают одинаково, чтобы по id нельзя было найти чужие...
    let foreign = app.get(&path).acting_as(&other).await;
    let missing = app.get("/wishlists/999999").acting_as(&other).await;

    assert_eq!(foreign.assert_not_found().status(), missing.assert_not_found().status());

    app.put(&path)
        .acting_as(&other)
        .form([("title", "Украден"), ("currency", "RUB")])
        .from(&path)
        .await
        .assert_not_found();

    let refreshed = Wishlist::find_or_fail(wishlist.id).await?;

    assert_eq!(refreshed.title, wishlist.title);

    app.get(&path).await.assert_redirect_to("/login");
    app.get("/wishlists").await.assert_redirect_to("/login");

    Ok(())
}

#[laravel::test]
async fn the_owner_page_shows_the_list_without_any_reservation_data(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let friend = user_named("Борис").await?;
    let wishlist = wishlist_of(&owner).await?;
    let gift = gift_on(&wishlist, "Лампа").await?;

    create!(Reservation {
        gift: &gift,
        user: &friend
    })
    .await?;

    app.get(owner_path(&wishlist))
        .acting_as(&owner)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Wishlists/Show")
        .equals("can_book", false)
        .equals("wishlist.is_owner", true)
        .equals("wishlist.owner_name", "Анна")
        .satisfies("wishlist.share_url", |url: String| url.ends_with(&wishlist.share_token))
        .has_count("gifts", 1)
        .first("gifts", |item| item.equals("id", gift.id).missing("reservation").etc());

    Ok(())
}

#[laravel::test]
async fn the_share_link_opens_the_list_to_guests_and_other_users(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let friend = user_named("Борис").await?;
    let taker = user_named("Виктор").await?;
    let wishlist = wishlist_of(&owner).await?;
    let free = gift_on(&wishlist, "Лампа").await?;
    let taken = gift_on(&wishlist, "Кружка").await?;
    let path = share_path(&wishlist);

    create!(Reservation {
        gift: &taken,
        user: &taker
    })
    .await?;

    app.get(&path)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Wishlists/Show")
        .equals("can_book", false)
        .equals("wishlist.is_owner", false)
        .first("gifts", |item| {
            item.equals("id", free.id).equals("reservation", "available").etc()
        })
        .scope("gifts.1", |item| {
            item.equals("id", taken.id).equals("reservation", "taken").etc()
        });

    app.get(&path)
        .acting_as(&friend)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("can_book", true)
        .scope("gifts.1", |item| item.equals("reservation", "taken").etc());

    // Сам владелец по ссылке видит то же, что и на своей странице: без броней.
    app.get(&path)
        .acting_as(&owner)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("can_book", false)
        .equals("wishlist.is_owner", true)
        .each("gifts", |item| item.missing("reservation").etc());

    Ok(())
}

#[laravel::test]
async fn a_reset_share_link_retires_the_old_one(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let wishlist = wishlist_of(&owner).await?;
    let path = owner_path(&wishlist);

    app.put(format!("{path}/share-token"))
        .acting_as(&owner)
        .from(&path)
        .await
        .assert_redirect_back_without_errors();

    let fresh = Wishlist::find_or_fail(wishlist.id).await?;

    assert_ne!(fresh.share_token, wishlist.share_token);

    app.get(share_path(&wishlist)).await.assert_not_found();
    app.get(share_path(&fresh)).await.assert_ok();

    Ok(())
}

#[laravel::test]
async fn an_open_page_of_a_retired_link_returns_the_user_home_with_a_notice(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let wishlist = wishlist_of(&owner).await?;
    let old = share_path(&wishlist);

    app.delete(owner_path(&wishlist))
        .acting_as(&owner)
        .from("/")
        .await
        .assert_redirect();

    // Запрос открытой вкладки повторяет версию ресурсов, как это делает клиент Inertia.
    let version = app.get("/").await.assert_inertia().page().version.clone();

    // Вкладка гостя обновляется опросом: вместо страницы ошибки она попадает на главную с объяснением.
    app.get(&old)
        .header("x-inertia", "true")
        .header("x-inertia-version", &version)
        .await
        .assert_redirect_to("/")
        .assert_session_has(
            "toast",
            json!({ "kind": "info", "message": "Список больше недоступен: владелец удалил его или сменил ссылку." }),
        );

    // Страница владельца ведёт назад к его спискам, а обычный запрос по ссылке остаётся 404.
    app.get(owner_path(&wishlist))
        .header("x-inertia", "true")
        .header("x-inertia-version", &version)
        .acting_as(&owner)
        .await
        .assert_redirect_to("/wishlists");
    app.get(&old).await.assert_not_found();

    Ok(())
}
#[laravel::test]
async fn pages_do_not_listen_for_events_when_broadcasting_is_off(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let wishlist = wishlist_of(&owner).await?;
    let response = app.get(owner_path(&wishlist)).acting_as(&owner).await;

    response.assert_ok().assert_inertia().equals("realtime", false);

    assert!(response.assert_inertia().page().metadata.live_props.is_empty());

    Ok(())
}

#[laravel::test(app = realtime_app)]
async fn the_owner_subscribes_to_content_changes_and_everyone_else_also_to_reservations(
    app: Application,
) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let friend = user_named("Борис").await?;
    let wishlist = wishlist_of(&owner).await?;
    let content = (share_channel(&wishlist), vec!["WishlistChanged".to_owned()]);
    let reservations = (reservations_channel(&wishlist), vec!["ReservationsChanged".to_owned()]);

    let page = app.get(owner_path(&wishlist)).acting_as(&owner).await;

    page.assert_ok().assert_inertia().equals("realtime", true);
    assert_eq!(listeners(page.assert_inertia(), "gifts"), vec![content.clone()]);

    // Владелец по ссылке на свой список всё равно не узнает о бронях.
    let page = app.get(share_path(&wishlist)).acting_as(&owner).await;

    assert_eq!(listeners(page.assert_inertia(), "gifts"), vec![content.clone()]);

    let page = app.get(share_path(&wishlist)).acting_as(&friend).await;

    assert_eq!(
        listeners(page.assert_inertia(), "gifts"),
        vec![content.clone(), reservations.clone()]
    );

    let page = app.get(share_path(&wishlist)).await;

    assert_eq!(listeners(page.assert_inertia(), "gifts"), vec![content, reservations]);

    Ok(())
}
