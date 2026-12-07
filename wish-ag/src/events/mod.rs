use laravel::broadcast::{self, Broadcast};
use laravel::event::Event;

#[derive(Event)]
#[event(broadcast(public = "wishlists.{share_token}", immediately))]
pub struct WishlistUpdated {
    #[event(skip)]
    pub share_token: String,
    pub wishlist_id: u64,
    pub kind: String,
    pub gift_id: Option<u64>,
}

#[derive(Event)]
#[event(broadcast(private = "wishlists.{share_token}.reservations", immediately))]
pub struct ReservationChanged {
    #[event(skip)]
    pub share_token: String,
    pub wishlist_id: u64,
    pub gift_id: u64,
    pub action: String,
}

pub async fn broadcast_to_others<E: Broadcast>(event: E) {
    if let Err(error) = broadcast::event(event).to_others().await {
        tracing::warn!(%error, "failed to deliver real-time broadcast");
    }
}
