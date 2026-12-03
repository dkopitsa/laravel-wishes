mod http;
mod store;
mod user;

use laravel::{Application, foundation::ApplicationBuilder, model};
use user::User;

pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_migrations(laravel::db::migrations!("database/migrations"))
        .with_auth(|auth, _| {
            auth.session::<model::Users<User>>();
        })
        .with_routing(|routing, _| {
            routing.web(http::routes).health("/up");
        })
}
