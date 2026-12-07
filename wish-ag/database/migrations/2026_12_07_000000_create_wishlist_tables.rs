use laravel::db::{AnyTransaction, col};

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("wishlists", |table| {
            table.id();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.string("title").length(160);
            table.text("description").nullable();
            table.date("event_date").nullable();
            table.string("share_token").length(48).unique();
            table.timestamps();

            table.index(["user_id", "created_at"]);
        })
        .await?;

    tx.schema()
        .create("gifts", |table| {
            table.id();
            table
                .foreign_id("wishlist_id")
                .constrained()
                .cascade_on_delete();
            table.string("title").length(200);
            table.text("description").nullable();
            table.decimal("price", 12, 2).nullable();
            table.string("currency").length(8).default("RUB");
            table.string("url").length(2048).nullable();
            table.string("image_url").length(2048).nullable();
            table.string("image_path").length(512).nullable();
            table.timestamps();

            table.index(["wishlist_id", "created_at"]);
            table.check("gifts_price_non_negative", col("price").ge(0));
        })
        .await?;

    tx.schema()
        .create("reservations", |table| {
            table.id();
            table
                .foreign_id("gift_id")
                .unique()
                .constrained()
                .cascade_on_delete();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.timestamps();

            table.index(["user_id", "created_at"]);
        })
        .await
}
