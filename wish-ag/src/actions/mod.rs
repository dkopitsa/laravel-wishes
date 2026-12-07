use laravel::db;
use laravel::prelude::*;

use crate::events::{ReservationChanged, broadcast_to_others};
use crate::models::{Reservation, User};

#[derive(Debug, PartialEq, Eq)]
pub enum ReserveOutcome {
    Reserved { wishlist_id: u64, gift_id: u64 },
    AlreadyReservedByMe { wishlist_id: u64, gift_id: u64 },
    Conflict { wishlist_id: u64, gift_id: u64 },
}

#[derive(Debug, PartialEq, Eq)]
pub enum CancelOutcome {
    Released { wishlist_id: u64, gift_id: u64 },
    AlreadyReleased,
}

#[derive(Debug, db::FromRow)]
struct LockedGift {
    gift_id: u64,
    wishlist_id: u64,
    owner_id: u64,
    share_token: String,
}

pub async fn reserve_gift(user: &User, share_token: &str, gift_id: u64) -> laravel::Result<ReserveOutcome> {
    let user_id = user.id;
    let token = share_token.to_owned();

    let (outcome, broadcast_token) = db::transaction(async |tx| {
        let locked = db::query!(
            tx,
            "SELECT g.id AS gift_id, g.wishlist_id, w.user_id AS owner_id, w.share_token
             FROM gifts g
             INNER JOIN wishlists w ON w.id = g.wishlist_id
             WHERE g.id = {gift_id} AND w.share_token = {token}
             FOR UPDATE OF g"
        )
        .select_one_as::<LockedGift>()
        .await?
        .or_abort(404)?;

        if locked.owner_id == user_id {
            laravel::abort!(403, "Нельзя бронировать подарки из собственного списка желаний.");
        }

        if let Some(existing) = Reservation::first_where(Reservation::gift_id.eq(locked.gift_id)).await? {
            let outcome = if existing.user_id == user_id {
                ReserveOutcome::AlreadyReservedByMe {
                    wishlist_id: locked.wishlist_id,
                    gift_id: locked.gift_id,
                }
            } else {
                ReserveOutcome::Conflict {
                    wishlist_id: locked.wishlist_id,
                    gift_id: locked.gift_id,
                }
            };

            return Ok((outcome, None));
        }

        let now = laravel::now().timestamp();
        let insert_result = db::query!(
            tx,
            "INSERT INTO reservations (gift_id, user_id, created_at, updated_at)
             VALUES ({locked.gift_id}, {user_id}, {now}, {now})"
        )
        .insert()
        .await;

        match insert_result {
            Ok(_) => Ok((
                ReserveOutcome::Reserved {
                    wishlist_id: locked.wishlist_id,
                    gift_id: locked.gift_id,
                },
                Some(locked.share_token),
            )),
            Err(error) if db::is_unique_violation(&error) => Ok((
                ReserveOutcome::Conflict {
                    wishlist_id: locked.wishlist_id,
                    gift_id: locked.gift_id,
                },
                None,
            )),
            Err(error) => Err(error),
        }
    })
    .await?;

    if let (ReserveOutcome::Reserved { wishlist_id, gift_id }, Some(share_token)) = (&outcome, broadcast_token) {
        broadcast_to_others(ReservationChanged {
            share_token,
            wishlist_id: *wishlist_id,
            gift_id: *gift_id,
            action: "reserved".to_owned(),
        })
        .await;
    }

    Ok(outcome)
}

pub async fn cancel_reservation(user: &User, share_token: &str, gift_id: u64) -> laravel::Result<CancelOutcome> {
    let user_id = user.id;
    let token = share_token.to_owned();

    let (outcome, broadcast_token) = db::transaction(async |tx| {
        let locked = db::query!(
            tx,
            "SELECT g.id AS gift_id, g.wishlist_id, w.user_id AS owner_id, w.share_token
             FROM gifts g
             INNER JOIN wishlists w ON w.id = g.wishlist_id
             WHERE g.id = {gift_id} AND w.share_token = {token}
             FOR UPDATE OF g"
        )
        .select_one_as::<LockedGift>()
        .await?
        .or_abort(404)?;

        if locked.owner_id == user_id {
            laravel::abort!(403, "Владелец списка не может управлять бронированиями.");
        }

        let Some(existing) = Reservation::first_where(Reservation::gift_id.eq(locked.gift_id)).await? else {
            return Ok((CancelOutcome::AlreadyReleased, None));
        };

        if existing.user_id != user_id {
            laravel::abort!(403, "Вы можете отменить только собственное бронирование.");
        }

        existing.delete().await?;

        Ok((
            CancelOutcome::Released {
                wishlist_id: locked.wishlist_id,
                gift_id: locked.gift_id,
            },
            Some(locked.share_token),
        ))
    })
    .await?;

    if let (CancelOutcome::Released { wishlist_id, gift_id }, Some(share_token)) = (&outcome, broadcast_token) {
        broadcast_to_others(ReservationChanged {
            share_token,
            wishlist_id: *wishlist_id,
            gift_id: *gift_id,
            action: "released".to_owned(),
        })
        .await;
    }

    Ok(outcome)
}
