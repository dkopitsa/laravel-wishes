mod http;
mod store;
mod user;

use laravel::Application;
use laravel::foundation::ApplicationBuilder;
use laravel::model;

pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_config(|config, env| {
            if env.get::<String>("SESSION_DRIVER").is_none() {
                config.session.driver = laravel::config::session::Driver::Database;
            }
            if env.get::<bool>("SESSION_ENCRYPT").is_none() {
                config.session.encrypt = true;
            }
            if env.get::<String>("CACHE_STORE").is_none() {
                config.cache.default = String::from("database");
            }
        })
        .with_migrations(laravel::db::migrations!("database/migrations"))
        .with_auth(|auth, _| {
            auth.session::<model::Users<user::User>>();
        })
        .with_routing(|routing, _| {
            routing.web(http::routes).health("/up");
        })
        .with_middleware(|middleware, _| {
            middleware.web(|web| {
                web.append(http::security_headers)
                    .append(laravel::http::middleware::LimitBody::bytes(32 * 1024));
            });
        })
}
