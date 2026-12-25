use axum::{
    Router,
    http::{Method, Uri},
};

use tower_http::{cors::CorsLayer, trace::TraceLayer};

use crate::{core::error::AppError, modules, state::AppState};

async fn not_found(uri: Uri) -> AppError {
    AppError::NotFound(format!("route not found: {uri}"))
}

async fn method_not_allowed(method: Method, uri: Uri) -> AppError {
    AppError::MethodNotAllowed(format!("method {method} not allowed for {uri}"))
}

pub fn create_app(state: AppState) -> Router {
    modules::files::spawn_background_tasks(state.clone());
    modules::cron::routes::spawn_scheduler(state.clone());

    let cors = CorsLayer::permissive();

    Router::new()
        .nest("/api", modules::router())
        .fallback(not_found)
        .method_not_allowed_fallback(method_not_allowed)
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .with_state(state)
}
