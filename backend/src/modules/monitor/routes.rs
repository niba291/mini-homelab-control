use axum::{
    Json, Router,
    body::Body,
    extract::Query,
    http::{header, Response},
    routing::{get, post},
};
use serde::{Deserialize, Serialize};

use crate::{core::error::AppError, state::AppState};

use super::{
    icon,
    probe::{self, CheckResult, MAX_URLS},
};

#[derive(Deserialize)]
struct CheckRequest {
    urls: Vec<String>,
}

#[derive(Serialize)]
struct CheckResponse {
    results: Vec<CheckResult>,
}

#[derive(Deserialize)]
struct IconQuery {
    url: String,
}

async fn check(
    Json(request): Json<CheckRequest>,
) -> Result<Json<CheckResponse>, AppError> {
    if request.urls.len() > MAX_URLS {
        return Err(AppError::BadRequest(format!(
            "too many urls: maximum is {MAX_URLS}"
        )));
    }

    let results = probe::check_many(request.urls).await;
    Ok(Json(CheckResponse { results }))
}

async fn icon_proxy(
    Query(query): Query<IconQuery>,
) -> Result<Response<Body>, AppError> {
    let icon = icon::fetch_cached(&query.url).await?;
    Response::builder()
        .header(header::CONTENT_TYPE, icon.content_type)
        .header(header::CACHE_CONTROL, "public, max-age=86400")
        .body(Body::from(icon.bytes))
        .map_err(|error| AppError::Internal(format!("failed to build icon response: {error}")))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/check", post(check))
        .route("/icon", get(icon_proxy))
}
