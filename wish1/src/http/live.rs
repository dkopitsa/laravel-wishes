use std::time::Duration;

use laravel::{
    auth::Auth,
    db::sqlx,
    http::sse::{Event, EventStream},
    prelude::*,
};
use uuid::Uuid;

use super::{ApiError, ApiResult, accounts::actor};
use crate::{
    store::{self, View},
    user::User,
};

pub async fn dashboard(auth: Auth<User>, session: Session) -> ApiResult<Response> {
    let viewer = actor(&auth).await?;
    stream(View::Dashboard(viewer), Some((session.id(), viewer))).await
}

pub async fn owned(
    auth: Auth<User>,
    Params(id): Params<Uuid>,
    session: Session,
) -> ApiResult<Response> {
    let viewer = actor(&auth).await?;
    stream(
        View::List {
            id,
            viewer: Some(viewer),
            shared: false,
        },
        Some((session.id(), viewer)),
    )
    .await
}

pub async fn shared(
    auth: Auth<User>,
    Params(id): Params<Uuid>,
    session: Session,
) -> ApiResult<Response> {
    let viewer = auth.id().await?;
    stream(
        View::List {
            id,
            viewer,
            shared: true,
        },
        viewer.map(|viewer| (session.id(), viewer)),
    )
    .await
}

async fn stream(view: View, session: Option<(String, i64)>) -> ApiResult<Response> {
    let db = store::connection()?;
    let initial = view.read(&db).await?.ok_or_else(ApiError::not_found)?;

    Ok(EventStream::channel(async move |sender| {
        let mut previous = initial;
        sender.send(Event::new("refresh", Json(true))).await?;

        // A new handshake rechecks expiry. While connected, stop as soon as the session is revoked.
        for tick in 1..=15 {
            tokio::time::sleep(Duration::from_secs(2)).await;
            if let Some((id, viewer)) = &session {
                let mut conn = db.acquire().await?;
                let active: bool = sqlx::query_scalar(
                    "SELECT EXISTS(SELECT 1 FROM sessions WHERE id = $1 AND user_id = $2)",
                )
                .bind(id)
                .bind(*viewer)
                .fetch_one(&mut *conn)
                .await?;
                if !active {
                    sender.send(Event::new("session", Json(true))).await?;
                    break;
                }
            }

            let Some(current) = view.read(&db).await? else {
                sender.send(Event::new("refresh", Json(true))).await?;
                break;
            };
            if current != previous {
                sender.send(Event::new("refresh", Json(true))).await?;
                previous = current;
            } else if tick % 5 == 0 {
                sender.send(Event::new("heartbeat", Json(true))).await?;
            }
        }
        Ok(())
    })
    .with_headers([
        ("cache-control", "private, no-store, no-transform"),
        ("x-accel-buffering", "no"),
    ])
    .into_response())
}
