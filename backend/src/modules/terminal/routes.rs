use std::path::PathBuf;

use axum::{
    extract::{
        ws::{WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::{header, HeaderMap},
    response::Response,
    routing::get,
    Router,
};
use portable_pty::PtySize;
use serde::Deserialize;

use crate::{core::error::AppError, state::AppState};

use super::session;

#[derive(Debug, Deserialize)]
struct TerminalQuery {
    cwd: Option<String>,
    cols: Option<u16>,
    rows: Option<u16>,
}

fn clamp_dimension(value: Option<u16>, default: u16, min: u16, max: u16) -> u16 {
    value.unwrap_or(default).clamp(min, max)
}

fn host_without_port(value: &str) -> &str {
    if value.starts_with('[') {
        return value
            .find(']')
            .map(|end| &value[..=end])
            .unwrap_or(value);
    }

    value.split(':').next().unwrap_or(value)
}

fn origin_host(origin: &str) -> Option<&str> {
    let authority = origin.split_once("://")?.1;
    let authority = authority.split('/').next()?;
    let authority = authority.rsplit_once('@').map_or(authority, |(_, rest)| rest);

    Some(host_without_port(authority))
}

fn origin_allowed(headers: &HeaderMap, origin: &str) -> bool {
    let Some(origin_host) = origin_host(origin) else {
        return false;
    };

    let local_host = headers
        .get(header::HOST)
        .and_then(|value| value.to_str().ok())
        .map(host_without_port);

    if matches!(origin_host, "localhost" | "127.0.0.1" | "[::1]") {
        return true;
    }

    if local_host == Some(origin_host) {
        return true;
    }

    std::env::var("POCKET_TERMINAL_ORIGINS")
        .map(|configured| {
            configured
                .split(',')
                .map(str::trim)
                .any(|allowed| !allowed.is_empty() && allowed == origin)
        })
        .unwrap_or(false)
}

fn validate_origin(headers: &HeaderMap) -> Result<(), AppError> {
    let Some(origin) = headers.get(header::ORIGIN) else {
        return Ok(());
    };

    let origin = origin
        .to_str()
        .map_err(|_| AppError::Forbidden("invalid origin".to_string()))?;

    if origin_allowed(headers, origin) {
        Ok(())
    } else {
        Err(AppError::Forbidden(format!(
            "origin not allowed: {origin}"
        )))
    }
}

async fn resolve_cwd(state: &AppState, cwd: Option<&str>) -> Result<PathBuf, AppError> {
    let root = state.root();

    let Some(cwd) = cwd.filter(|value| !value.is_empty()) else {
        return Ok(root.to_path_buf());
    };

    let requested = state.resolve_visible_path(cwd)?;

    let resolved = tokio::fs::canonicalize(&requested)
        .await
        .map_err(|err| match err.kind() {
            std::io::ErrorKind::NotFound => AppError::NotFound(format!("cwd not found: {cwd}")),
            std::io::ErrorKind::PermissionDenied => {
                AppError::Forbidden(format!("permission denied: {cwd}"))
            }
            _ => AppError::Internal(format!("{cwd}: {err}")),
        })?;

    if !resolved.starts_with(root) {
        return Err(AppError::Forbidden(format!(
            "cwd outside the allowed root: {cwd}"
        )));
    }

    let metadata = tokio::fs::metadata(&resolved)
        .await
        .map_err(|err| AppError::Internal(format!("{cwd}: {err}")))?;

    if !metadata.is_dir() {
        return Err(AppError::BadRequest(format!(
            "cwd is not a directory: {cwd}"
        )));
    }

    Ok(resolved)
}

async fn terminal_ws(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<TerminalQuery>,
    ws: WebSocketUpgrade,
) -> Result<Response, AppError> {
    validate_origin(&headers)?;

    let permit = state
        .terminal_sessions()
        .clone()
        .try_acquire_owned()
        .map_err(|_| AppError::Unavailable("too many active terminal sessions".to_string()))?;

    let cwd = resolve_cwd(&state, query.cwd.as_deref()).await?;

    let size = PtySize {
        rows: clamp_dimension(query.rows, 24, 2, 200),
        cols: clamp_dimension(query.cols, 80, 2, 500),
        pixel_width: 0,
        pixel_height: 0,
    };

    Ok(ws.on_upgrade(move |socket: WebSocket| async move {
        let _permit = permit;

        if let Err(err) = session::run(socket, cwd, size).await {
            tracing::warn!(error = %err, "terminal session failed");
        }
    }))
}

pub fn router() -> Router<AppState> {
    Router::new().route("/ws", get(terminal_ws))
}

#[cfg(test)]
mod tests {
    use super::{host_without_port, origin_host};

    #[test]
    fn host_without_port_keeps_ipv6_literal() {
        assert_eq!(host_without_port("192.168.1.10:8080"), "192.168.1.10");
        assert_eq!(host_without_port("[::1]:8080"), "[::1]");
        assert_eq!(host_without_port("[::1]"), "[::1]");
        assert_eq!(host_without_port("pocket"), "pocket");
    }

    #[test]
    fn origin_host_parses_browser_origins() {
        assert_eq!(origin_host("http://192.168.1.10:3000"), Some("192.168.1.10"));
        assert_eq!(
            origin_host("https://pocket.example.com/some/path"),
            Some("pocket.example.com")
        );
        assert_eq!(origin_host("http://[::1]:3000"), Some("[::1]"));
        assert_eq!(origin_host("http://user@host:3000"), Some("host"));
        assert_eq!(origin_host("null"), None);
    }
}
