use app::models::{Gift, User, Wishlist};
use laravel::Application;
use laravel::model::create;

pub async fn user_named(name: &str) -> laravel::Result<User> {
    create!(User::factory() { name }).await
}

pub async fn wishlist_of(user: &User) -> laravel::Result<Wishlist> {
    Wishlist::factory().for_(Wishlist::user, user).create().await
}

pub async fn gift_on(wishlist: &Wishlist, title: &str) -> laravel::Result<Gift> {
    create!(Gift::factory() { wishlist, title }).await
}

pub fn owner_path(wishlist: &Wishlist) -> String {
    format!("/wishlists/{}", wishlist.id)
}

pub fn share_path(wishlist: &Wishlist) -> String {
    format!("/w/{}", wishlist.share_token)
}

pub fn gift_path(wishlist: &Wishlist, gift: &Gift) -> String {
    format!("/wishlists/{}/gifts/{}", wishlist.id, gift.id)
}

pub fn reservation_path(wishlist: &Wishlist, gift: &Gift) -> String {
    format!("{}/reservation", gift_path(wishlist, gift))
}

pub fn share_channel(wishlist: &Wishlist) -> String {
    format!("wishlists.{}", wishlist.share_token)
}

pub fn reservations_channel(wishlist: &Wishlist) -> String {
    format!("{}.reservations", share_channel(wishlist))
}

/// Приложение, которое отправляет события в Reverb: только так страница подписывается на каналы и
/// разрешает подписки через `/broadcasting/auth`.
pub fn realtime_app() -> Application {
    app::testing::configure()
        .with_envs([
            ("BROADCAST_CONNECTION", "reverb"),
            ("REVERB_APP_ID", "test"),
            ("REVERB_APP_KEY", "test"),
            ("REVERB_APP_SECRET", "test"),
        ])
        .create()
}
