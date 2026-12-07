use app::events::WishlistUpdated;
use app::models::{User, Wishlist};
use laravel::broadcast;
use laravel::testing::prelude::*;

#[laravel::test]
async fn guests_cannot_access_wishlists_dashboard(app: Application) {
    app.get("/wishlists").await.assert_redirect_to("/login");
}

#[laravel::test]
async fn owner_can_create_update_and_delete_a_wishlist(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let broadcasts = broadcast::fake();

    app.post("/wishlists")
        .acting_as(&owner)
        .form([
            ("title", "День рождения 2026"),
            ("description", "Идеи подарков на праздник"),
            ("event_date", "2026-12-25"),
        ])
        .await
        .assert_redirect();

    let wishlist = Wishlist::first_where(Wishlist::user_id.eq(owner.id))
        .await?
        .expect("wishlist created");

    assert_eq!(wishlist.title, "День рождения 2026");
    assert_eq!(wishlist.share_token.len(), 24);

    app.patch(format!("/wishlists/{}", wishlist.id))
        .acting_as(&owner)
        .form([("title", "Новый год 2027"), ("description", "Обновлённый список")])
        .await
        .assert_redirect();

    let updated = Wishlist::find_or_fail(wishlist.id).await?;
    assert_eq!(updated.title, "Новый год 2027");

    broadcasts.assert_broadcasted_where::<WishlistUpdated>(|event| {
        event.channels == [format!("wishlists.{}", wishlist.share_token)] && event.payload["kind"] == "wishlist_updated"
    });

    app.delete(format!("/wishlists/{}", wishlist.id))
        .acting_as(&owner)
        .await
        .assert_redirect_to("/wishlists");

    app.assert_model_missing(&wishlist).await;

    broadcasts.assert_broadcasted_where::<WishlistUpdated>(|event| {
        event.channels == [format!("wishlists.{}", wishlist.share_token)] && event.payload["kind"] == "wishlist_deleted"
    });

    Ok(())
}

#[laravel::test]
async fn wishlist_validation_requires_title(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;

    app.post("/wishlists")
        .acting_as(&owner)
        .form([("title", "")])
        .await
        .assert_redirect()
        .assert_invalid(&["title"]);

    app.assert_database_empty("wishlists").await;

    Ok(())
}

#[laravel::test]
async fn non_owners_cannot_update_or_delete_someone_elses_wishlist(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let stranger = User::factory().create().await?;
    let wishlist = Wishlist::factory().for_(Wishlist::user, &owner).create().await?;

    app.patch(format!("/wishlists/{}", wishlist.id))
        .acting_as(&stranger)
        .form([("title", "Hacked")])
        .await
        .assert_forbidden();

    app.delete(format!("/wishlists/{}", wishlist.id))
        .acting_as(&stranger)
        .await
        .assert_forbidden();

    app.assert_model_exists(&wishlist).await;

    Ok(())
}
