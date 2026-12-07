use laravel::db::{AnyTransaction, col};

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("gifts", |table| {
            table.id();
            table.foreign_id("wishlist_id").constrained().cascade_on_delete();
            table.string("title");
            table.text("description").nullable();
            table.decimal("price", 12, 2).nullable();
            table.text("link").nullable();
            table.string("image_path").nullable();
            table.text("image_url").nullable();
            table.timestamps();

            table.index(["wishlist_id", "id"]);
            table.check("gifts_price_check", col("price").ge(0));
            table.check(
                "gifts_single_image_check",
                col("image_path").is_null() | col("image_url").is_null(),
            );
        })
        .await
}
