use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("reservations", |table| {
            table.id();
            // Уникальный индекс на `gift_id` — гарантия базы данных: у подарка не больше одной брони...
            table.foreign_id("gift_id").unique().constrained().cascade_on_delete();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.timestamps();

            table.index(["user_id", "created_at"]);
        })
        .await
}
