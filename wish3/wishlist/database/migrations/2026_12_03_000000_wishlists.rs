use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.query("CREATE TABLE lists (id text PRIMARY KEY, owner_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE, title varchar(120) NOT NULL)").statement().await?;
    tx.query("CREATE INDEX lists_owner ON lists(owner_id)").statement().await?;
    tx.query("CREATE TABLE gifts (id text PRIMARY KEY, list_id text NOT NULL REFERENCES lists(id) ON DELETE CASCADE, title varchar(120) NOT NULL, description text NOT NULL, price bigint CHECK(price >= 0), link text NOT NULL, image text NOT NULL, reserved_by bigint REFERENCES users(id) ON DELETE SET NULL)").statement().await?;
    tx.query("CREATE INDEX gifts_list ON gifts(list_id)").statement().await?;
    Ok(())
}
