use laravel::db::{
    self, Connection,
    sqlx::{Postgres, Row, types::Json},
};
use laravel::hash::PasswordHash;
use serde::Serialize;
use serde_json::Value;
use uuid::Uuid;

use crate::user::User;

pub struct ListFields {
    pub title: String,
    pub description: String,
}

pub struct GiftFields {
    pub content: ListFields,
    pub price_kopecks: Option<i32>,
    pub product_url: Option<String>,
    pub image_url: Option<String>,
}

#[derive(Serialize)]
pub struct ListSummary {
    token: Uuid,
    title: String,
    description: String,
    count: i64,
}

pub fn database() -> laravel::Result<Connection<Postgres>> {
    db::default_connection_for()
}

pub async fn create_user(
    name: String,
    email: String,
    password: PasswordHash,
) -> laravel::Result<Option<User>> {
    let inserted = database()?
        .query("INSERT INTO users (name, email, password) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id")
        .bind(name)
        .bind(email)
        .bind(password.as_str().to_owned())
        .select_one()
        .await?;

    match inserted {
        Some(row) => User::find(row.try_get::<i64, _>("id")?).await,
        None => Ok(None),
    }
}

pub async fn dashboard(owner: i64) -> laravel::Result<Vec<ListSummary>> {
    let rows = database()?
        .query(
            "SELECT w.share_token, w.title, w.description, count(g.id) AS count
                FROM wishlists w LEFT JOIN gifts g ON g.wishlist_id = w.id
                WHERE w.owner_id = $1 GROUP BY w.id ORDER BY w.created_at DESC, w.id",
        )
        .bind(owner)
        .select()
        .await?;

    rows.into_iter()
        .map(|row| {
            Ok(ListSummary {
                token: row.try_get("share_token")?,
                title: row.try_get("title")?,
                description: row.try_get("description")?,
                count: row.try_get("count")?,
            })
        })
        .collect()
}

pub async fn show_list(token: Uuid, viewer: Option<i64>) -> laravel::Result<Option<Value>> {
    database()?
        .query(include_str!("../database/sql/show_list.sql"))
        .bind(token)
        .bind(viewer)
        .select_one()
        .await?
        .map(|row| Ok(row.try_get::<Json<Value>, _>("wishlist")?.0))
        .transpose()
}

pub async fn create_list(
    owner: i64,
    id: Uuid,
    fields: ListFields,
) -> laravel::Result<Option<Uuid>> {
    let db = database()?;
    let created = db
        .query(
            "INSERT INTO wishlists (id, owner_id, title, description) VALUES ($1, $2, $3, $4)
                            ON CONFLICT (id) DO NOTHING RETURNING share_token",
        )
        .bind(id)
        .bind(owner)
        .bind(fields.title)
        .bind(fields.description)
        .select_one()
        .await?;
    let row = match created {
        Some(row) => Some(row),
        None => {
            db.query("SELECT share_token FROM wishlists WHERE id = $1 AND owner_id = $2")
                .bind(id)
                .bind(owner)
                .select_one()
                .await?
        }
    };
    row.map(|row| Ok(row.try_get("share_token")?)).transpose()
}

pub async fn update_list(owner: i64, token: Uuid, fields: ListFields) -> laravel::Result<bool> {
    let count = database()?
        .query(include_str!("../database/sql/update_list.sql"))
        .bind(token)
        .bind(owner)
        .bind(fields.title)
        .bind(fields.description)
        .update()
        .await?;
    Ok(count > 0)
}

pub async fn delete_list(owner: i64, token: Uuid) -> laravel::Result<bool> {
    let count = database()?
        .query("DELETE FROM wishlists WHERE share_token = $1 AND owner_id = $2")
        .bind(token)
        .bind(owner)
        .delete()
        .await?;
    Ok(count > 0)
}

pub async fn add_gift(
    owner: i64,
    token: Uuid,
    gift: Uuid,
    fields: GiftFields,
) -> laravel::Result<bool> {
    let db = database()?;
    let count = db.query(
        "INSERT INTO gifts (id, wishlist_id, owner_id, title, description, price_kopecks, product_url, image_url)
         SELECT $3, w.id, w.owner_id, $4, $5, $6, $7, $8 FROM wishlists w
         WHERE w.share_token = $1 AND w.owner_id = $2 FOR KEY SHARE
         ON CONFLICT (id) DO NOTHING")
        .bind(token).bind(owner).bind(gift)
        .bind(fields.content.title).bind(fields.content.description).bind(fields.price_kopecks)
        .bind(fields.product_url).bind(fields.image_url)
        .insert().await?.rows_affected();

    if count > 0 {
        return Ok(true);
    }

    Ok(db
        .query(
            "SELECT 1 FROM gifts g JOIN wishlists w ON w.id = g.wishlist_id
                 WHERE w.share_token = $1 AND g.owner_id = $2 AND g.id = $3",
        )
        .bind(token)
        .bind(owner)
        .bind(gift)
        .select_one()
        .await?
        .is_some())
}

pub async fn update_gift(
    owner: i64,
    token: Uuid,
    gift: Uuid,
    fields: GiftFields,
) -> laravel::Result<bool> {
    let count = database()?
        .query(include_str!("../database/sql/update_gift.sql"))
        .bind(token)
        .bind(owner)
        .bind(gift)
        .bind(fields.content.title)
        .bind(fields.content.description)
        .bind(fields.price_kopecks)
        .bind(fields.product_url)
        .bind(fields.image_url)
        .update()
        .await?;
    Ok(count > 0)
}

pub async fn delete_gift(owner: i64, token: Uuid, gift: Uuid) -> laravel::Result<bool> {
    let count = database()?
        .query(
            "DELETE FROM gifts g USING wishlists w
         WHERE w.share_token = $1 AND g.wishlist_id = w.id AND g.owner_id = $2 AND g.id = $3",
        )
        .bind(token)
        .bind(owner)
        .bind(gift)
        .delete()
        .await?;
    Ok(count > 0)
}

pub enum ReservationOutcome {
    Done,
    Missing,
    OwnList,
    Taken,
}

pub async fn reserve(token: Uuid, gift: Uuid, user: i64) -> laravel::Result<ReservationOutcome> {
    let db = database()?;
    let count = db
        .query(include_str!("../database/sql/reserve.sql"))
        .bind(token)
        .bind(gift)
        .bind(user)
        .update()
        .await?;

    if count > 0 {
        return Ok(ReservationOutcome::Done);
    }
    let row = db
        .query(
            "SELECT g.owner_id FROM gifts g JOIN wishlists w ON w.id = g.wishlist_id
                        WHERE w.share_token = $1 AND g.id = $2",
        )
        .bind(token)
        .bind(gift)
        .select_one()
        .await?;
    Ok(match row {
        None => ReservationOutcome::Missing,
        Some(row) if row.try_get::<i64, _>("owner_id")? == user => ReservationOutcome::OwnList,
        Some(_) => ReservationOutcome::Taken,
    })
}

pub async fn cancel(token: Uuid, gift: Uuid, user: i64, reservation: Uuid) -> laravel::Result<()> {
    database()?
        .query(include_str!("../database/sql/cancel.sql"))
        .bind(token)
        .bind(gift)
        .bind(user)
        .bind(reservation)
        .update()
        .await?;
    Ok(())
}
