use laravel::broadcast::Channel;
use laravel::event::Event;

use crate::models::Wishlist;

/// Содержимое списка изменилось: название, описание, подарки. Событие получает каждый, у кого есть
/// ссылка на список, включая его владельца.
#[derive(Event)]
#[event(broadcast(private = "wishlists.{share}"))]
pub struct WishlistChanged {
    pub(crate) share: String,
}

/// Изменились брони на подарки. Владелец списка не может подписаться на этот канал, чтобы не узнать,
/// что и когда ему дарят. Само событие ничего не несёт: подписчики заново запрашивают данные у сервера,
/// а тот отдаёт каждому ровно то, что ему можно видеть.
#[derive(Event)]
#[event(broadcast(private = "wishlists.{share}.reservations"))]
pub struct ReservationsChanged {
    pub(crate) share: String,
}

impl WishlistChanged {
    pub fn of(wishlist: &Wishlist) -> Self {
        Self {
            share: wishlist.share_token.clone(),
        }
    }
}

impl ReservationsChanged {
    pub fn of(wishlist: &Wishlist) -> Self {
        Self {
            share: wishlist.share_token.clone(),
        }
    }
}

/// Канал изменений содержания списка.
pub fn wishlist_channel(wishlist: &Wishlist) -> laravel::Result<Channel> {
    Channel::private(format!("wishlists.{}", wishlist.share_token))
}

/// Канал изменений броней, недоступный владельцу списка.
pub fn reservations_channel(wishlist: &Wishlist) -> laravel::Result<Channel> {
    Channel::private(format!("wishlists.{}.reservations", wishlist.share_token))
}

/// Отправляет ли сервер события в Reverb. Когда соединение `log` или `discard`, страницы не
/// подписываются на каналы и обновляются только опросом.
pub fn realtime_enabled() -> bool {
    laravel::config().broadcasting.default == "reverb"
}

/// Рассылает событие подписчикам, не проваливая запрос: данные к этому моменту уже сохранены, а
/// браузеры восстановят актуальное состояние после переподключения или очередного опроса...
pub async fn announce<E: Send + Sync + 'static>(event: E) {
    if let Err(error) = laravel::event::dispatch(event).await {
        laravel::report(error);
    }
}
