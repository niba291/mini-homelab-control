use axum::Router;

pub mod admin;
pub mod cron;
pub mod files;
pub mod health;
pub mod monitor;
pub mod system;
pub mod terminal;

use crate::state::AppState;

pub fn router() -> Router<AppState> {
    Router::new()
        .nest("/admin", admin::routes::router())
        .nest("/cron", cron::routes::router())
        .nest("/health", health::routes::router())
        .nest("/monitor", monitor::routes::router())
        .nest("/files", files::routes::router())
        .nest("/system", system::routes::router())
        .nest("/terminal", terminal::routes::router())
}
