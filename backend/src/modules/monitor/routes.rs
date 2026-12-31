use std::net::SocketAddr;

use axum::{
    Json, Router,
    body::Body,
    extract::{ConnectInfo, Query},
    http::{header, Response},
    routing::{get, post},
};
use serde::{Deserialize, Serialize};

use crate::{core::error::AppError, state::AppState};

use super::{
    icon,
    probe::{self, CheckResult, MAX_URLS},
    rate_limit,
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
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    Json(request): Json<CheckRequest>,
) -> Result<Json<CheckResponse>, AppError> {
    if request.urls.len() > MAX_URLS {
        return Err(AppError::BadRequest(format!(
            "too many urls: maximum is {MAX_URLS}"
        )));
    }
    if !rate_limit::allow_check(addr.ip()) {
        return Err(AppError::TooManyRequests(
            "too many monitor checks".to_string(),
        ));
    }

    let results = probe::check_many(request.urls).await;
    Ok(Json(CheckResponse { results }))
}

fn icon_response(icon: icon::CachedIcon) -> Result<Response<Body>, AppError> {
    let sandbox = icon.content_type == "image/svg+xml";
    let mut builder = Response::builder()
        .header(header::CONTENT_TYPE, icon.content_type)
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::CACHE_CONTROL, "public, max-age=86400");

    if sandbox {
        builder = builder.header(header::CONTENT_SECURITY_POLICY, "sandbox");
    }

    builder
        .body(Body::from(icon.bytes))
        .map_err(|error| AppError::Internal(format!("failed to build icon response: {error}")))
}

async fn icon_proxy(
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    Query(query): Query<IconQuery>,
) -> Result<Response<Body>, AppError> {
    if !rate_limit::allow_icon(addr.ip()) {
        return Err(AppError::TooManyRequests(
            "too many icon requests".to_string(),
        ));
    }
    let icon = icon::fetch_cached(&query.url).await?;
    icon_response(icon)
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/check", post(check))
        .route("/icon", get(icon_proxy))
}

#[cfg(test)]
mod tests {
    use axum::http::{StatusCode, header};

    use super::icon_response;
    use crate::modules::monitor::icon::CachedIcon;

    fn icon(content_type: &str) -> CachedIcon {
        CachedIcon {
            bytes: b"<svg></svg>".to_vec(),
            content_type: content_type.to_string(),
        }
    }

    #[test]
    fn svg_icons_are_sandboxed() {
        let response = icon_response(icon("image/svg+xml")).unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response
                .headers()
                .get(header::CONTENT_SECURITY_POLICY)
                .unwrap(),
            "sandbox"
        );
        assert_eq!(
            response
                .headers()
                .get(header::X_CONTENT_TYPE_OPTIONS)
                .unwrap(),
            "nosniff"
        );
    }

    #[test]
    fn raster_icons_are_not_sandboxed() {
        let response = icon_response(icon("image/png")).unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        assert!(response
            .headers()
            .get(header::CONTENT_SECURITY_POLICY)
            .is_none());
        assert_eq!(
            response
                .headers()
                .get(header::X_CONTENT_TYPE_OPTIONS)
                .unwrap(),
            "nosniff"
        );
    }
}
