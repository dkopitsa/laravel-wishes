use laravel::http::StatusCode;
use laravel::inertia;
use laravel::prelude::*;
use serde_json::json;

use crate::actions::{self, CancelOutcome, ReserveOutcome};
use crate::models::User;

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Params((share_token, gift_id)): Params<(String, u64)>,
    request: Request,
) -> laravel::Result<Response> {
    let outcome = actions::reserve_gift(&user, &share_token, gift_id).await?;

    if request.wants_json() {
        return Ok(match outcome {
            ReserveOutcome::Reserved { gift_id, .. } => (
                StatusCode::CREATED,
                Json(json!({
                    "status": "reserved",
                    "gift_id": gift_id,
                    "message": "Подарок успешно забронирован.",
                })),
            )
                .into_response(),
            ReserveOutcome::AlreadyReservedByMe { gift_id, .. } => (
                StatusCode::OK,
                Json(json!({
                    "status": "already_reserved_by_me",
                    "gift_id": gift_id,
                    "message": "Этот подарок уже забронирован вами.",
                })),
            )
                .into_response(),
            ReserveOutcome::Conflict { gift_id, .. } => (
                StatusCode::CONFLICT,
                Json(json!({
                    "status": "conflict",
                    "gift_id": gift_id,
                    "message": "Этот подарок уже успел забронировать другой пользователь.",
                })),
            )
                .into_response(),
        });
    }

    match outcome {
        ReserveOutcome::Reserved { .. } => {
            inertia::flash("toast", "Подарок забронирован! Владелец списка об этом не узнает.")?;
        }
        ReserveOutcome::AlreadyReservedByMe { .. } => {
            inertia::flash("toast", "Этот подарок уже забронирован вами.")?;
        }
        ReserveOutcome::Conflict { .. } => {
            inertia::flash(
                "conflict",
                "Этот подарок только что успел забронировать другой пользователь.",
            )?;
        }
    }

    Ok(Redirect::back().into_response())
}

pub async fn destroy(
    Authenticated(user): Authenticated<User>,
    Params((share_token, gift_id)): Params<(String, u64)>,
    request: Request,
) -> laravel::Result<Response> {
    let outcome = actions::cancel_reservation(&user, &share_token, gift_id).await?;

    if request.wants_json() {
        let status = match outcome {
            CancelOutcome::Released { .. } => "released",
            CancelOutcome::AlreadyReleased => "already_released",
        };
        return Ok((
            StatusCode::OK,
            Json(json!({
                "status": status,
                "gift_id": gift_id,
                "message": "Бронирование отменено.",
            })),
        )
            .into_response());
    }

    inertia::flash("toast", "Бронирование отменено.")?;

    Ok(Redirect::back().into_response())
}
