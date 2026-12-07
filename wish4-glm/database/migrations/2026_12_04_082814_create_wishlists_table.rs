use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("wishlists", |table| {
            table.id();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.string("title");
            table.text("description").nullable();
            table.string("currency").length(3).default("RUB");
            table.string("share_token").length(64).unique();
            table.timestamps();

            table.index(["user_id", "id"]);
        })
        .await
}
