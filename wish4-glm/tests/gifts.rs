#[allow(dead_code)]
#[path = "common/mod.rs"]
mod common;

use app::events::WishlistChanged;
use app::models::{Gift, Reservation, Wishlist};
use laravel::broadcast;
use laravel::http::client::Attachment;
use laravel::model::create;
use laravel::storage;
use laravel::testing::prelude::*;

use common::*;

fn form(title: &str, price: &str, link: &str) -> [(&'static str, String); 3] {
    [
        ("title", title.to_owned()),
        ("price", price.to_owned()),
        ("link", link.to_owned()),
    ]
}

#[laravel::test]
async fn the_owner_adds_a_gift_with_an_uploaded_image(app: Application) -> laravel::Result<()> {
    let disk = storage::fake("public")?;
    let owner = user_named("Анна").await?;
    let wishlist = wishlist_of(&owner).await?;
    let page = owner_path(&wishlist);

    app.post(format!("{page}/gifts"))
        .acting_as(&owner)
        .attach("image", Attachment::fake_image("lamp.png", 64, 64))
        .form([
            ("title", "Лампа".to_owned()),
            ("description", "Тёплый свет".to_owned()),
            ("price", "1500.50".to_owned()),
            ("link", "https://example.com/lamp".to_owned()),
        ])
        .from(&page)
        .await
        .assert_redirect_back_without_errors()
        .assert_session_has("toast", json!({ "kind": "success", "message": "Подарок добавлен." }));

    let gift = Gift::first_where(Gift::title.eq("Лампа")).await?.unwrap();

    assert_eq!(gift.wishlist_id, wishlist.id);
    assert_eq!(gift.price, Some("1500.50".parse()?));
    assert_eq!(gift.link.as_deref(), Some("https://example.com/lamp"));
    assert_eq!(gift.image_url, None);

    let image = gift.image_path.clone().unwrap();

    assert!(image.starts_with("gifts/"));
    disk.assert_exists(&image).await;

    app.get(&page)
        .acting_as(&owner)
        .await
        .assert_ok()
        .assert_inertia()
        .first("gifts", |item| {
            item.equals("id", gift.id)
                .satisfies("price", |price: String| price.parse::<f64>() == Ok(1500.5))
                .satisfies("image", |url: String| url.ends_with(&image))
                .equals("image_link", serde_json::Value::Null)
                .etc()
        });

    Ok(())
}

#[laravel::test]
async fn a_gift_image_may_come_from_a_link(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let wishlist = wishlist_of(&owner).await?;
    let page = owner_path(&wishlist);
    let url = "https://example.com/cat.jpg";

    app.post(format!("{page}/gifts"))
        .acting_as(&owner)
        .form([
            ("title", "Кот".to_owned()),
            ("image_url", url.to_owned()),
            ("remove_image", "0".to_owned()),
        ])
        .from(&page)
        .await
        .assert_redirect_back_without_errors();

    let gift = Gift::first_where(Gift::title.eq("Кот")).await?.unwrap();

    assert_eq!(gift.image_path, None);
    assert_eq!(gift.image_url.as_deref(), Some(url));

    app.get(&page)
        .acting_as(&owner)
        .await
        .assert_ok()
        .assert_inertia()
        .first("gifts", |item| {
            item.equals("image", url).equals("image_link", url).etc()
        });

    Ok(())
}

#[laravel::test]
async fn a_gift_needs_a_title_a_sane_price_and_working_links(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let wishlist = wishlist_of(&owner).await?;
    let page = owner_path(&wishlist);
    let route = format!("{page}/gifts");

    app.post(&route)
        .acting_as(&owner)
        .form(form("", "100", ""))
        .from(&page)
        .await
        .assert_redirect_back_with_errors(&["title"]);

    app.post(&route)
        .acting_as(&owner)
        .form(form("Лампа", "12.345", ""))
        .from(&page)
        .await
        .assert_redirect_back_with_errors(&["price"]);

    app.post(&route)
        .acting_as(&owner)
        .form(form("Лампа", "-5", ""))
        .from(&page)
        .await
        .assert_redirect_back_with_errors(&["price"]);

    app.post(&route)
        .acting_as(&owner)
        .form(form("Лампа", "100", "javascript:alert(1)"))
        .from(&page)
        .await
        .assert_redirect_back_with_errors(&["link"]);

    app.post(&route)
        .acting_as(&owner)
        .attach("image", Attachment::fake("notes.txt", 12))
        .form(form("Лампа", "100", ""))
        .from(&page)
        .await
        .assert_redirect_back_with_errors(&["image"]);

    app.assert_database_count("gifts", 0).await;

    Ok(())
}

#[laravel::test]
async fn the_owner_edits_a_gift_and_swaps_its_image(app: Application) -> laravel::Result<()> {
    let disk = storage::fake("public")?;
    let owner = user_named("Анна").await?;
    let wishlist = wishlist_of(&owner).await?;
    let page = owner_path(&wishlist);

    app.post(format!("{page}/gifts"))
        .acting_as(&owner)
        .attach("image", Attachment::fake_image("first.png", 32, 32))
        .form(form("Лампа", "100", ""))
        .from(&page)
        .await
        .assert_redirect();

    let gift = Gift::first_where(Gift::title.eq("Лампа")).await?.unwrap();
    let first = gift.image_path.clone().unwrap();
    let route = gift_path(&wishlist, &gift);

    app.put(&route)
        .acting_as(&owner)
        .attach("image", Attachment::fake_image("second.png", 32, 32))
        .form(form("Торшер", "250", "https://example.com/torsher"))
        .from(&page)
        .await
        .assert_redirect_back_without_errors();

    let gift = Gift::find_or_fail(gift.id).await?;

    assert_eq!(gift.title, "Торшер");
    assert_eq!(gift.price, Some(250.into()));
    let second = gift.image_path.clone().unwrap();

    assert_ne!(first, second);
    disk.assert_missing(&first).await;
    disk.assert_exists(&second).await;

    Ok(())
}

#[laravel::test]
async fn the_owner_can_remove_an_image_or_replace_it_with_a_link(app: Application) -> laravel::Result<()> {
    let disk = storage::fake("public")?;
    let owner = user_named("Анна").await?;
    let wishlist = wishlist_of(&owner).await?;
    let page = owner_path(&wishlist);

    app.post(format!("{page}/gifts"))
        .acting_as(&owner)
        .attach("image", Attachment::fake_image("lamp.png", 32, 32))
        .form(form("Лампа", "100", ""))
        .from(&page)
        .await
        .assert_redirect();

    let gift = Gift::first_where(Gift::title.eq("Лампа")).await?.unwrap();
    let uploaded = gift.image_path.clone().unwrap();
    let route = gift_path(&wishlist, &gift);

    app.put(&route)
        .acting_as(&owner)
        .form([
            ("title", "Лампа".to_owned()),
            ("currency", "RUB".to_owned()),
            ("remove_image", "1".to_owned()),
        ])
        .from(&page)
        .await
        .assert_redirect_back_without_errors();

    let gift = Gift::find_or_fail(gift.id).await?;

    assert_eq!(gift.image_path, None);
    disk.assert_missing(&uploaded).await;

    app.put(&route)
        .acting_as(&owner)
        .form([
            ("title", "Лампа".to_owned()),
            ("image_url", "https://example.com/lamp.jpg".to_owned()),
        ])
        .from(&page)
        .await
        .assert_redirect_back_without_errors();

    let gift = Gift::find_or_fail(gift.id).await?;

    assert_eq!(gift.image_path, None);
    assert_eq!(gift.image_url.as_deref(), Some("https://example.com/lamp.jpg"));

    Ok(())
}

#[laravel::test]
async fn deleting_a_gift_removes_its_image_and_reservation(app: Application) -> laravel::Result<()> {
    let disk = storage::fake("public")?;
    let owner = user_named("Анна").await?;
    let friend = user_named("Борис").await?;
    let wishlist = wishlist_of(&owner).await?;
    let page = owner_path(&wishlist);

    app.post(format!("{page}/gifts"))
        .acting_as(&owner)
        .attach("image", Attachment::fake_image("lamp.png", 32, 32))
        .form(form("Лампа", "100", ""))
        .from(&page)
        .await
        .assert_redirect();

    let gift = Gift::first_where(Gift::title.eq("Лампа")).await?.unwrap();
    let uploaded = gift.image_path.clone().unwrap();

    create!(Reservation {
        gift: &gift,
        user: &friend
    })
    .await?;

    app.delete(gift_path(&wishlist, &gift))
        .acting_as(&owner)
        .from(&page)
        .await
        .assert_redirect_back_without_errors();

    app.assert_model_missing(&gift).await;
    app.assert_database_empty("reservations").await;
    disk.assert_missing(&uploaded).await;

    Ok(())
}

#[laravel::test]
async fn only_the_owner_of_the_list_changes_its_gifts(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let other = user_named("Борис").await?;
    let wishlist = wishlist_of(&owner).await?;
    let gift = gift_on(&wishlist, "Лампа").await?;
    let page = owner_path(&wishlist);

    app.post(format!("{page}/gifts"))
        .acting_as(&other)
        .form(form("Чужой подарок", "100", ""))
        .from(&page)
        .await
        .assert_not_found();

    app.put(gift_path(&wishlist, &gift))
        .acting_as(&other)
        .form(form("Украден", "100", ""))
        .from(&page)
        .await
        .assert_not_found();

    app.delete(gift_path(&wishlist, &gift))
        .acting_as(&other)
        .from(&page)
        .await
        .assert_not_found();

    app.post(format!("{page}/gifts"))
        .form(form("Лампа", "100", ""))
        .from(&page)
        .await
        .assert_redirect_to("/login");

    app.assert_database_count("gifts", 1).await;

    Ok(())
}

#[laravel::test]
async fn a_gift_is_found_only_inside_its_own_list(app: Application) -> laravel::Result<()> {
    let owner = user_named("Анна").await?;
    let one = wishlist_of(&owner).await?;
    let two = wishlist_of(&owner).await?;
    let gift = gift_on(&one, "Лампа").await?;
    let page = owner_path(&two);

    app.put(gift_path(&two, &gift))
        .acting_as(&owner)
        .form(form("Не отсюда", "100", ""))
        .from(&page)
        .await
        .assert_not_found();

    app.delete(gift_path(&two, &gift))
        .acting_as(&owner)
        .from(&page)
        .await
        .assert_not_found();
    app.post(format!("{}/gifts/{}/reservation", owner_path(&two), gift.id))
        .acting_as(&owner)
        .from(&page)
        .await
        .assert_not_found();

    let gift = Gift::find_or_fail(gift.id).await?;

    assert_eq!(gift.title, "Лампа");

    Ok(())
}

#[laravel::test]
async fn changes_to_gifts_are_broadcast_to_the_lists_channel(app: Application) -> laravel::Result<()> {
    let broadcasts = broadcast::fake();
    let owner = user_named("Анна").await?;
    let wishlist = wishlist_of(&owner).await?;
    let gift = gift_on(&wishlist, "Лампа").await?;
    let page = owner_path(&wishlist);

    let channel = format!("private-{}", share_channel(&wishlist));
    let assert_content_change = || {
        broadcasts.assert_broadcasted_where::<WishlistChanged>(|event| {
            event.channels == [channel.as_str()] && event.payload == json!({})
        });
    };

    app.post(format!("{page}/gifts"))
        .acting_as(&owner)
        .form(form("Кружка", "100", ""))
        .from(&page)
        .await
        .assert_redirect();

    assert_content_change();

    app.put(gift_path(&wishlist, &gift))
        .acting_as(&owner)
        .form(form("Лампа新版", "200", ""))
        .from(&page)
        .await
        .assert_redirect();

    assert_content_change();

    app.delete(gift_path(&wishlist, &gift))
        .acting_as(&owner)
        .from(&page)
        .await
        .assert_redirect();

    assert_content_change();
    broadcasts.assert_broadcasted_times::<WishlistChanged>(3);

    Ok(())
}

#[laravel::test]
async fn renaming_the_list_is_broadcast_too(app: Application) -> laravel::Result<()> {
    let broadcasts = broadcast::fake();
    let owner = user_named("Анна").await?;
    let wishlist: Wishlist = wishlist_of(&owner).await?;
    let page = owner_path(&wishlist);

    app.put(&page)
        .acting_as(&owner)
        .form([("title", "Новый год".to_owned()), ("currency", "RUB".to_owned())])
        .from(&page)
        .await
        .assert_redirect_back_without_errors();

    let channel = format!("private-{}", share_channel(&wishlist));

    broadcasts.assert_broadcasted_where::<WishlistChanged>(|event| event.channels == [channel.as_str()]);

    Ok(())
}
