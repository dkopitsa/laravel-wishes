use laravel::prelude::*;

use crate::events::{self, ReservationsChanged};
use crate::models::{Gift, Reservation, ReservationPolicy, User, Wishlist};
use crate::support::Toast;

/// Бронирует подарок за вошедшим пользователем. Кто победит при одновременной попытке, решает
/// уникальный индекс базы данных; проигравший получает 409 и понятное уведомление.
pub async fn store(
    Authenticated(user): Authenticated<User>,
    wishlist: Wishlist,
    gift: Gift,
) -> laravel::Result<Redirect> {
    user.authorize(ReservationPolicy::create, (&wishlist, &gift)).await?;

    let created = Reservation::place(&gift, &user).await?;
    // Повторный запрос (например, после потери ответа) не конфликт: бронь уже ваша.
    let toast = if created {
        events::announce(ReservationsChanged::of(&wishlist)).await;

        Toast::success("Подарок забронирован за вами.")
    } else {
        Toast::info("Вы уже забронировали этот подарок.")
    };

    Ok(Redirect::back().with("toast", toast))
}

/// Снимает бронь пользователя. Чужую бронь запрос не затрагивает, а повторное снятие ничего не меняет.
pub async fn destroy(
    Authenticated(user): Authenticated<User>,
    wishlist: Wishlist,
    gift: Gift,
) -> laravel::Result<Redirect> {
    user.authorize(ReservationPolicy::cancel, &wishlist).await?;

    if !Reservation::release(&gift, &user).await? {
        return Ok(Redirect::back().with("toast", Toast::info("У вас нет брони на этот подарок.")));
    }

    events::announce(ReservationsChanged::of(&wishlist)).await;

    Ok(Redirect::back().with("toast", Toast::success("Бронь снята, подарок снова доступен.")))
}
