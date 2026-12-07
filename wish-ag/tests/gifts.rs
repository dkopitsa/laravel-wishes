use app::events::WishlistUpdated;
use app::models::{Gift, User, Wishlist};
use laravel::http::client::Attachment;
use laravel::testing::prelude::*;
use laravel::{broadcast, storage};

#[laravel::test]
async fn owner_can_add_update_and_delete_gifts(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let wishlist = Wishlist::factory().for_(Wishlist::user, &owner).create().await?;
    let broadcasts = broadcast::fake();

    app.post(format!("/wishlists/{}/gifts", wishlist.id))
        .acting_as(&owner)
        .form([
            ("title", "Механическая клавиатура"),
            ("description", "Тихие свитч-переключатели"),
            ("price", "12500.50"),
            ("currency", "RUB"),
            ("url", "https://example.com/keyboard"),
            ("image_url", "https://example.com/keyboard.jpg"),
        ])
        .await
        .assert_redirect();

    let gift = Gift::first_where(Gift::wishlist_id.eq(wishlist.id))
        .await?
        .expect("gift created");

    assert_eq!(gift.title, "Механическая клавиатура");
    assert_eq!(
        gift.price.as_ref().map(ToString::to_string).as_deref(),
        Some("12500.50")
    );
    assert_eq!(gift.currency, "RUB");

    broadcasts.assert_broadcasted_where::<WishlistUpdated>(|event| {
        event.channels == [format!("wishlists.{}", wishlist.share_token)]
            && event.payload["kind"] == "gift_added"
            && event.payload["gift_id"] == gift.id
    });

    app.patch(format!("/wishlists/{}/gifts/{}", wishlist.id, gift.id))
        .acting_as(&owner)
        .form([
            ("title", "Клавиатура Keychron"),
            ("price", "14990"),
            ("currency", "RUB"),
        ])
        .await
        .assert_redirect();

    let updated = Gift::find_or_fail(gift.id).await?;
    assert_eq!(updated.title, "Клавиатура Keychron");

    app.delete(format!("/wishlists/{}/gifts/{}", wishlist.id, gift.id))
        .acting_as(&owner)
        .await
        .assert_redirect();

    app.assert_model_missing(&gift).await;

    Ok(())
}

#[laravel::test]
async fn gift_validation_rejects_negative_price_and_invalid_urls(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let wishlist = Wishlist::factory().for_(Wishlist::user, &owner).create().await?;

    app.post(format!("/wishlists/{}/gifts", wishlist.id))
        .acting_as(&owner)
        .form([
            ("title", "Bad gift"),
            ("price", "-50"),
            ("url", "not-a-valid-url"),
            ("image_url", "javascript:alert(1)"),
        ])
        .await
        .assert_redirect()
        .assert_invalid(&["price", "url", "image_url"]);

    app.assert_database_empty("gifts").await;

    Ok(())
}

#[laravel::test]
async fn owner_can_upload_gift_image_and_it_is_deleted_with_gift(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let wishlist = Wishlist::factory().for_(Wishlist::user, &owner).create().await?;
    let disk = storage::fake("public")?;

    app.post(format!("/wishlists/{}/gifts", wishlist.id))
        .acting_as(&owner)
        .attach("image_file", Attachment::fake_image("camera.png", 320, 240))
        .form([("title", "Плёночный фотоаппарат")])
        .await
        .assert_redirect();

    let gift = Gift::first_where(Gift::wishlist_id.eq(wishlist.id))
        .await?
        .expect("gift with uploaded image created");

    let stored_path = gift.image_path.clone().expect("image path stored");
    assert!(gift.image_url.as_deref() == Some(&format!("/storage/{stored_path}")));
    disk.assert_exists(&stored_path).await;

    app.delete(format!("/wishlists/{}/gifts/{}", wishlist.id, gift.id))
        .acting_as(&owner)
        .await
        .assert_redirect();

    disk.assert_missing(&stored_path).await;

    Ok(())
}

#[laravel::test]
async fn non_owners_cannot_modify_gifts_in_another_users_wishlist(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let stranger = User::factory().create().await?;
    let wishlist = Wishlist::factory().for_(Wishlist::user, &owner).create().await?;
    let gift = Gift::factory().for_(Gift::wishlist, &wishlist).create().await?;

    app.post(format!("/wishlists/{}/gifts", wishlist.id))
        .acting_as(&stranger)
        .form([("title", "Unwanted gift")])
        .await
        .assert_forbidden();

    app.patch(format!("/wishlists/{}/gifts/{}", wishlist.id, gift.id))
        .acting_as(&stranger)
        .form([("title", "Tampered")])
        .await
        .assert_forbidden();

    app.delete(format!("/wishlists/{}/gifts/{}", wishlist.id, gift.id))
        .acting_as(&stranger)
        .await
        .assert_forbidden();

    app.assert_model_exists(&gift).await;

    Ok(())
}
