use axum::{
    extract::{
        Query, State,
        ws::{Message, WebSocket, WebSocketUpgrade},
    },
    response::Response,
};
use notify::{Event, EventKind, RecursiveMode, Watcher};

use crate::{core::error::AppError, state::AppState};

use super::dto::PathQuery;

fn is_change_event(event: &Event) -> bool {
    matches!(
        event.kind,
        EventKind::Create(_)
            | EventKind::Modify(_)
            | EventKind::Remove(_)
            | EventKind::Any
            | EventKind::Other
    )
}

async fn resolve_dir(state: &AppState, path: Option<&str>) -> Result<std::path::PathBuf, AppError> {
    let requested = match path.filter(|value| !value.is_empty()) {
        Some(path) => state.resolve_visible_path(path)?,
        None => state.root().to_path_buf(),
    };

    let resolved = tokio::fs::canonicalize(&requested)
        .await
        .map_err(|err| match err.kind() {
            std::io::ErrorKind::NotFound => {
                AppError::NotFound(format!("path not found: {}", requested.display()))
            }
            std::io::ErrorKind::PermissionDenied => {
                AppError::Forbidden(format!("permission denied: {}", requested.display()))
            }
            _ => AppError::Internal(format!("{}: {err}", requested.display())),
        })?;

    if !resolved.starts_with(state.root()) {
        return Err(AppError::Forbidden(format!(
            "path outside the allowed root: {}",
            resolved.display()
        )));
    }

    let metadata = tokio::fs::metadata(&resolved)
        .await
        .map_err(|err| AppError::Internal(format!("{}: {err}", resolved.display())))?;

    if !metadata.is_dir() {
        return Err(AppError::BadRequest(format!(
            "path is not a directory: {}",
            resolved.display()
        )));
    }

    Ok(resolved)
}

pub(super) async fn watch(
    State(state): State<AppState>,
    Query(query): Query<PathQuery>,
    ws: WebSocketUpgrade,
) -> Result<Response, AppError> {
    let dir = resolve_dir(&state, query.path.as_deref()).await?;
    let (tx, mut rx) = tokio::sync::mpsc::channel::<()>(1);

    let mut watcher = notify::recommended_watcher(move |result: notify::Result<Event>| {
        match result {
            Ok(event) if is_change_event(&event) => {
                let _ = tx.try_send(());
            }
            Ok(_) => {}
            Err(err) => tracing::warn!(error = %err, "file watch error"),
        }
    })
    .map_err(|err| AppError::Internal(format!("file watcher: {err}")))?;

    watcher
        .watch(&dir, RecursiveMode::NonRecursive)
        .map_err(|err| AppError::Internal(format!("file watcher: {err}")))?;

    Ok(ws.on_upgrade(move |socket| async move {
        let _watcher = watcher;
        run(socket, &mut rx).await;
    }))
}

async fn run(mut socket: WebSocket, rx: &mut tokio::sync::mpsc::Receiver<()>) {
    loop {
        tokio::select! {
            event = rx.recv() => {
                if event.is_none() {
                    break;
                }
                while rx.try_recv().is_ok() {}
                if socket
                    .send(Message::Text("{\"type\":\"change\"}".into()))
                    .await
                    .is_err()
                {
                    break;
                }
            }
            message = socket.recv() => {
                match message {
                    Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                    _ => {}
                }
            }
        }
    }
}
