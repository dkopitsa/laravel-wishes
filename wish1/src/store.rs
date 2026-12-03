use laravel::db::{self, sqlx, sqlx::Connection as _};
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::http::{ApiError, ApiResult};

type Postgres = sqlx::Postgres;
type Db = db::Connection<Postgres>;
type PgConnection = sqlx::PgConnection;
type Pooled = sqlx::pool::PoolConnection<Postgres>;

pub fn connection() -> laravel::Result<Db> {
    db::default_connection_for::<Postgres>()
}

async fn acquire() -> ApiResult<Pooled> {
    Ok(connection()?.acquire().await?)
}

#[derive(Clone, Copy)]
pub enum View {
    Dashboard(i64),
    List {
        id: Uuid,
        viewer: Option<i64>,
        shared: bool,
    },
}

impl View {
    pub async fn read(self, db: &Db) -> laravel::Result<Option<Value>> {
        let mut conn = db.acquire().await?;
        let data = match self {
            Self::Dashboard(actor) => {
                sqlx::query_scalar(include_str!("../database/sql/dashboard.sql"))
                    .bind(actor)
                    .fetch_optional(&mut *conn)
                    .await?
            }
            Self::List { id, viewer, shared } => {
                sqlx::query_scalar(include_str!("../database/sql/list_view.sql"))
                    .bind(id)
                    .bind(viewer)
                    .bind(shared)
                    .fetch_optional(&mut *conn)
                    .await?
            }
        };
        Ok(data)
    }
}

#[derive(Serialize, serde::Deserialize)]
pub struct ListFields {
    pub title: String,
    #[serde(default)]
    pub description: String,
}

#[derive(Serialize, serde::Deserialize)]
pub struct GiftFields {
    pub title: String,
    #[serde(default)]
    pub description: String,
    pub price_kopecks: Option<i64>,
    pub product_url: Option<String>,
    pub image_url: Option<String>,
}

#[derive(Serialize)]
pub enum Action {
    CreateList(ListFields),
    UpdateList(Uuid, ListFields),
    DeleteList(Uuid),
    CreateGift(Uuid, GiftFields),
    UpdateGift(Uuid, Uuid, GiftFields),
    DeleteGift(Uuid, Uuid),
    Book(Uuid, Uuid),
    Cancel(Uuid, Uuid),
}

impl Action {
    fn resource_id(&self) -> Uuid {
        match self {
            Self::CreateList(_) | Self::CreateGift(..) => Uuid::new_v4(),
            Self::UpdateList(id, _) | Self::DeleteList(id) => *id,
            Self::UpdateGift(_, id, _)
            | Self::DeleteGift(_, id)
            | Self::Book(_, id)
            | Self::Cancel(_, id) => *id,
        }
    }

    pub async fn apply(self, actor: i64, request_id: Uuid) -> ApiResult<Uuid> {
        let resource_id = self.resource_id();
        let fingerprint = Sha256::digest(serde_json::to_vec(&self).map_err(ApiError::internal)?);
        let fingerprint: &[u8] = fingerprint.as_ref();
        let mut pool_conn = acquire().await?;
        let mut tx = pool_conn.begin().await?;

        let inserted = sqlx::query(
            "INSERT INTO mutation_receipts (actor_id, request_id, fingerprint, resource_id)
             VALUES ($1, $2, $3, $4) ON CONFLICT (actor_id, request_id) DO NOTHING",
        )
        .bind(actor)
        .bind(request_id)
        .bind(fingerprint)
        .bind(resource_id)
        .execute(&mut *tx)
        .await?
        .rows_affected();

        if inserted == 0 {
            let (stored, id): (Vec<u8>, Uuid) = sqlx::query_as(
                "SELECT fingerprint, resource_id FROM mutation_receipts
                 WHERE actor_id = $1 AND request_id = $2",
            )
            .bind(actor)
            .bind(request_id)
            .fetch_one(&mut *tx)
            .await?;
            tx.rollback().await?;
            if stored.as_slice() != fingerprint {
                return Err(ApiError::conflict(
                    "Этот ключ запроса уже использован для другого действия.",
                ));
            }
            return Ok(id);
        }

        self.execute(&mut tx, actor, resource_id).await?;
        tx.commit().await?;
        Ok(resource_id)
    }

    async fn execute(self, conn: &mut PgConnection, actor: i64, id: Uuid) -> ApiResult<()> {
        let changed = match self {
            Self::CreateList(data) => sqlx::query(
                "INSERT INTO wishlists (id, share_token, owner_id, title, description)
                 VALUES ($1, $2, $3, $4, $5)",
            )
            .bind(id)
            .bind(Uuid::new_v4())
            .bind(actor)
            .bind(data.title)
            .bind(data.description)
            .execute(conn)
            .await?,
            Self::UpdateList(_, data) => sqlx::query(
                "UPDATE wishlists SET title = $3, description = $4
                 WHERE id = $1 AND owner_id = $2",
            )
            .bind(id)
            .bind(actor)
            .bind(data.title)
            .bind(data.description)
            .execute(conn)
            .await?,
            Self::DeleteList(_) => sqlx::query(
                "DELETE FROM wishlists WHERE id = $1 AND owner_id = $2",
            )
            .bind(id)
            .bind(actor)
            .execute(conn)
            .await?,
            Self::CreateGift(list, data) => sqlx::query(
                "INSERT INTO gifts
                    (id, wishlist_id, owner_id, title, description, price_kopecks, product_url, image_url)
                 SELECT $1, id, owner_id, $4, $5, $6, $7, $8
                 FROM wishlists WHERE id = $2 AND owner_id = $3 FOR KEY SHARE",
            )
            .bind(id)
            .bind(list)
            .bind(actor)
            .bind(data.title)
            .bind(data.description)
            .bind(data.price_kopecks)
            .bind(data.product_url)
            .bind(data.image_url)
            .execute(conn)
            .await?,
            Self::UpdateGift(list, _, data) => sqlx::query(
                "UPDATE gifts SET title = $4, description = $5, price_kopecks = $6,
                    product_url = $7, image_url = $8
                 WHERE id = $1 AND wishlist_id = $2 AND owner_id = $3",
            )
            .bind(id)
            .bind(list)
            .bind(actor)
            .bind(data.title)
            .bind(data.description)
            .bind(data.price_kopecks)
            .bind(data.product_url)
            .bind(data.image_url)
            .execute(conn)
            .await?,
            Self::DeleteGift(list, _) => sqlx::query(
                "DELETE FROM gifts WHERE id = $1 AND wishlist_id = $2 AND owner_id = $3",
            )
            .bind(id)
            .bind(list)
            .bind(actor)
            .execute(conn)
            .await?,
            Self::Book(token, gift) => return reserve(conn, token, gift, actor, true).await,
            Self::Cancel(token, gift) => return reserve(conn, token, gift, actor, false).await,
        };
        if changed.rows_affected() == 0 {
            return Err(ApiError::not_found());
        }
        Ok(())
    }
}

async fn reserve(
    conn: &mut PgConnection,
    token: Uuid,
    gift: Uuid,
    actor: i64,
    book: bool,
) -> ApiResult<()> {
    // Deletion and booking lock the parent list before touching the gift.
    let (list, owner): (Uuid, i64) =
        sqlx::query_as("SELECT id, owner_id FROM wishlists WHERE share_token = $1 FOR KEY SHARE")
            .bind(token)
            .fetch_optional(&mut *conn)
            .await?
            .ok_or_else(ApiError::not_found)?;
    if owner == actor {
        return Err(ApiError::forbidden(
            "Бронирование доступно только гостям списка.",
        ));
    }
    sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM gifts WHERE id = $1 AND wishlist_id = $2 FOR KEY SHARE",
    )
    .bind(gift)
    .bind(list)
    .fetch_optional(&mut *conn)
    .await?
    .ok_or_else(ApiError::not_found)?;

    if book {
        let changed = sqlx::query(
            "INSERT INTO reservations (gift_id, owner_id, booked_by)
             VALUES ($1, $2, $3) ON CONFLICT (gift_id) DO NOTHING",
        )
        .bind(gift)
        .bind(owner)
        .bind(actor)
        .execute(conn)
        .await?;
        if changed.rows_affected() == 0 {
            return Err(ApiError::conflict(
                "Этот подарок уже забронирован. Выберите другой.",
            ));
        }
    } else {
        let changed = sqlx::query("DELETE FROM reservations WHERE gift_id = $1 AND booked_by = $2")
            .bind(gift)
            .bind(actor)
            .execute(conn)
            .await?;
        if changed.rows_affected() == 0 {
            return Err(ApiError::forbidden("Можно отменить только свою бронь."));
        }
    }
    Ok(())
}
