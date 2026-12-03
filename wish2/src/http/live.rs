use std::time::{Duration, Instant};

use laravel::auth::Auth;
use laravel::context::Context;
use laravel::db::sqlx::Row;
use laravel::http::{
    Request,
    sse::{Event, EventStream},
};
use laravel::routing::Params;
use tokio::sync::Semaphore;
use uuid::Uuid;

use super::login_required;
use crate::{store, user::User};

static CONNECTIONS: Semaphore = Semaphore::const_new(256);
const INTERVAL: Duration = Duration::from_secs(2);
const STREAM_LIFETIME: Duration = Duration::from_secs(45);

struct Subscriber {
    user_id: i64,
    session_id: String,
}

enum Feed {
    Dashboard(Subscriber),
    Wishlist(Uuid, Option<Subscriber>),
}

pub async fn dashboard(auth: Auth<User>, request: Request) -> laravel::Result<EventStream> {
    let user_id = auth.id().await?.ok_or_else(login_required)?;
    stream(Feed::Dashboard(subscriber(user_id, &request)?))
}

pub async fn wishlist(
    Params(token): Params<Uuid>,
    auth: Auth<User>,
    request: Request,
) -> laravel::Result<EventStream> {
    let viewer = auth
        .id()
        .await?
        .map(|id| subscriber(id, &request))
        .transpose()?;
    stream(Feed::Wishlist(token, viewer))
}

fn subscriber(user_id: i64, request: &Request) -> laravel::Result<Subscriber> {
    Ok(Subscriber {
        user_id,
        session_id: request.session()?.id(),
    })
}

fn stream(feed: Feed) -> laravel::Result<EventStream> {
    let permit = CONNECTIONS.try_acquire().map_err(|_| laravel::abort(503))?;
    let context = Context::current().expect("a stream starts in a Laravel request");
    let stream = async_stream::stream! {
        let _permit = permit;
        let deadline = Instant::now() + STREAM_LIFETIME;
        let mut previous = None;

        while Instant::now() < deadline {
            match context.clone().scope(feed.revision()).await {
                Ok(revision) => {
                    if previous.as_deref() != Some(revision.as_str()) {
                        previous = Some(revision);
                        yield Event::new("change", "1");
                    }
                }
                Err(_) => {
                    yield Event::new("unavailable", "1");
                    break;
                }
            }
            tokio::time::sleep(INTERVAL).await;
        }
    };
    Ok(EventStream::new(stream).end_with(Event::new("renew", "1")))
}

impl Feed {
    async fn revision(&self) -> laravel::Result<String> {
        let db = store::database()?;
        let row = match self {
            Self::Dashboard(subscriber) => {
                if !subscriber.active().await? {
                    return Ok(String::from("signed-out"));
                }

                db.query("SELECT md5(COALESCE(string_agg(
                    w.id::text || w.content_version::text || ':' || w.gift_count::text, ',' ORDER BY w.id
                ), '')) AS revision
                FROM (
                    SELECT l.id, l.content_version, count(g.id) AS gift_count
                    FROM wishlists l LEFT JOIN gifts g ON g.wishlist_id = l.id
                    WHERE l.owner_id = $1 GROUP BY l.id
                ) w")
                    .bind(subscriber.user_id).select_one().await?
            }
            Self::Wishlist(token, subscriber) => {
                let viewer = match subscriber {
                    Some(subscriber) if subscriber.active().await? => Some(subscriber.user_id),
                    _ => None,
                };
                let row = db
                    .query(include_str!("../../database/sql/wishlist_revision.sql"))
                    .bind(*token)
                    .bind(viewer)
                    .select_one()
                    .await?;
                // A logout must invalidate the current view even when the list is empty.
                if subscriber.is_some() && viewer.is_none() {
                    return Ok(String::from("signed-out"));
                }
                row
            }
        };
        match row {
            Some(row) => Ok(row.try_get("revision")?),
            None => Ok(String::from("missing")),
        }
    }
}

impl Subscriber {
    async fn active(&self) -> laravel::Result<bool> {
        let ttl = laravel::config().session.lifetime.as_secs() as i64;
        let row = store::database()?
            .query(
                "SELECT 1 FROM sessions WHERE id = $1 AND user_id = $2
               AND last_activity >= CURRENT_TIMESTAMP - ($3::bigint * interval '1 second')",
            )
            .bind(self.session_id.clone())
            .bind(self.user_id)
            .bind(ttl)
            .select_one()
            .await?;
        Ok(row.is_some())
    }
}
