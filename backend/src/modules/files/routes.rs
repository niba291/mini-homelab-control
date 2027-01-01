use std::path::Path;

use axum::{
    Json, Router,
    body::Body,
    extract::{Query, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::Response,
    routing::{get, post},
};
use futures_util::TryStreamExt;
use tokio_util::io::ReaderStream;

use crate::{core::error::AppError, state::AppState};

use super::{
    delete, download,
    dto::{
        DeleteQuery, DeleteResponse, FileEntry, FileInfoResponse, ListQuery, ListResponse,
        MkdirResponse, PathQuery, RenameQuery, RenameResponse, ThumbnailQuery, UploadQuery,
        UploadResponse,
    },
    info, list::{self, Pagination, Sort},
    mkdir,
    range::{self, RangeSelection},
    rename, thumbnail, upload, watch,
};

const DOWNLOAD_CACHE_CONTROL: &str = "private, no-cache";

fn require_query<'a>(value: Option<&'a str>, name: &str) -> Result<&'a str, AppError> {
    value
        .filter(|value| !value.is_empty())
        .ok_or_else(|| AppError::BadRequest(format!("missing `{name}` query parameter")))
}

fn parse_bool(value: Option<&str>, name: &str) -> Result<bool, AppError> {
    match value {
        None | Some("false") => Ok(false),
        Some("true") => Ok(true),
        Some(other) => Err(AppError::BadRequest(format!(
            "invalid `{name}` value: {other} (expected true or false)"
        ))),
    }
}

fn visible_path(state: &AppState, path: &str) -> Result<String, AppError> {
    state
        .resolve_visible_path(path)
        .map(|path| path.to_string_lossy().into_owned())
}

async fn list_dir(
    State(state): State<AppState>,
    Query(query): Query<PathQuery>,
    Query(list_query): Query<ListQuery>,
) -> Result<Json<ListResponse>, AppError> {
    let requested = query
        .path
        .as_deref()
        .map(|path| visible_path(&state, path))
        .transpose()?;
    let pagination = Pagination::new(list_query.page, list_query.page_size);
    let sort = Sort::new(list_query.sort.as_deref(), list_query.order.as_deref())?;
    let outcome = list::list(
        state.root(),
        requested.as_deref(),
        pagination,
        sort,
        list_query.q.as_deref(),
        state.size_cache(),
    )
    .await?;

    Ok(Json(ListResponse {
        path: state
            .visible_path(Path::new(&outcome.path))
            .to_string_lossy()
            .into_owned(),
        entries: outcome
            .entries
            .into_iter()
            .map(|entry| {
                let mut entry = FileEntry::from(entry);
                entry.path = state
                    .visible_path(Path::new(&entry.path))
                    .to_string_lossy()
                    .into_owned();
                entry
            })
            .collect(),
        total: outcome.total,
        page: outcome.page,
        page_size: outcome.page_size,
        has_more: outcome.has_more,
    }))
}

async fn file_info(
    State(state): State<AppState>,
    Query(query): Query<PathQuery>,
) -> Result<Json<FileInfoResponse>, AppError> {
    let path = require_query(query.path.as_deref(), "path")?;
    let path = visible_path(&state, path)?;
    let outcome = info::info(state.root(), &path, state.size_cache()).await?;

    Ok(Json(FileInfoResponse {
        name: outcome.name,
        path: state
            .visible_path(Path::new(&outcome.path))
            .to_string_lossy()
            .into_owned(),
        is_dir: outcome.is_dir,
        size: outcome.size,
        modified: outcome.modified,
        created: outcome.created,
        accessed: outcome.accessed,
        mime_type: outcome.mime_type,
        extension: outcome.extension,
    }))
}

async fn download_file(
    State(state): State<AppState>,
    Query(query): Query<PathQuery>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    let path = require_query(query.path.as_deref(), "path")?;

    let path = visible_path(&state, path)?;
    let outcome = download::open(state.root(), &path).await?;

    let download::DownloadOutcome {
        size,
        content_type,
        content_disposition,
        etag,
        file,
    } = outcome;

    let if_none_match = headers
        .get(header::IF_NONE_MATCH)
        .and_then(|value| value.to_str().ok());

    if if_none_match.is_some_and(|value| thumbnail::if_none_match_matches(value, &etag)) {
        let mut response = Response::new(Body::empty());
        *response.status_mut() = StatusCode::NOT_MODIFIED;
        let response_headers = response.headers_mut();
        response_headers.insert(
            header::ETAG,
            HeaderValue::from_str(&etag)
                .map_err(|_| AppError::Internal("invalid etag header".to_string()))?,
        );
        response_headers.insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static(DOWNLOAD_CACHE_CONTROL),
        );
        return Ok(response);
    }

    let range_header = headers
        .get(header::RANGE)
        .and_then(|value| value.to_str().ok())
        .filter(|_| {
            headers
                .get(header::IF_RANGE)
                .and_then(|value| value.to_str().ok())
                .is_none_or(|if_range| thumbnail::if_none_match_matches(if_range, &etag))
        });

    let (mut response, length) = match range::parse(range_header, size) {
        RangeSelection::Full => (
            Response::new(Body::from_stream(ReaderStream::new(file))),
            Some(size),
        ),
        RangeSelection::Partial(byte_range) => {
            let body = download::seek_and_take(file, byte_range).await?;
            let mut response = Response::new(Body::from_stream(ReaderStream::new(body)));
            *response.status_mut() = StatusCode::PARTIAL_CONTENT;

            if let Ok(value) = HeaderValue::from_str(&format!(
                "bytes {}-{}/{}",
                byte_range.start, byte_range.end, size
            )) {
                response
                    .headers_mut()
                    .insert(header::CONTENT_RANGE, value);
            }

            (response, Some(byte_range.len()))
        }
        RangeSelection::Unsatisfiable => {
            let mut response = Response::new(Body::empty());
            *response.status_mut() = StatusCode::RANGE_NOT_SATISFIABLE;

            if let Ok(value) = HeaderValue::from_str(&format!("bytes */{size}")) {
                response
                    .headers_mut()
                    .insert(header::CONTENT_RANGE, value);
            }

            (response, None)
        }
    };

    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static(content_type),
    );
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    if download::needs_sandbox(content_type) {
        headers.insert(
            header::CONTENT_SECURITY_POLICY,
            HeaderValue::from_static("sandbox"),
        );
    }
    headers.insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    headers.insert(
        header::ETAG,
        HeaderValue::from_str(&etag)
            .map_err(|_| AppError::Internal("invalid etag header".to_string()))?,
    );
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static(DOWNLOAD_CACHE_CONTROL),
    );
    if let Some(length) = length
        && let Ok(value) = HeaderValue::from_str(&length.to_string())
    {
        headers.insert(header::CONTENT_LENGTH, value);
    }
    if let Ok(value) = HeaderValue::from_str(&content_disposition) {
        headers.insert(header::CONTENT_DISPOSITION, value);
    }

    Ok(response)
}

async fn upload_file(
    State(state): State<AppState>,
    Query(query): Query<UploadQuery>,
    headers: HeaderMap,
    body: Body,
) -> Result<(StatusCode, Json<UploadResponse>), AppError> {
    let path = require_query(query.path.as_deref(), "path")?;
    let overwrite = parse_bool(query.overwrite.as_deref(), "overwrite")?;
    let path = visible_path(&state, path)?;
    let if_match = headers
        .get(header::IF_MATCH)
        .and_then(|value| value.to_str().ok());

    let outcome = upload::upload(
        state.root(),
        &path,
        overwrite,
        if_match,
        state.upload_locks(),
        body.into_data_stream().map_err(std::io::Error::other),
    )
    .await?;

    state.size_cache().clear();

    Ok((
        if outcome.overwritten {
            StatusCode::OK
        } else {
            StatusCode::CREATED
        },
        Json(UploadResponse {
            path: state
                .visible_path(Path::new(&outcome.path))
                .to_string_lossy()
                .into_owned(),
            size: outcome.size,
            overwritten: outcome.overwritten,
            etag: outcome.etag,
        }),
    ))
}

async fn make_dir(
    State(state): State<AppState>,
    Query(query): Query<PathQuery>,
) -> Result<(StatusCode, Json<MkdirResponse>), AppError> {
    let path = require_query(query.path.as_deref(), "path")?;
    let path = visible_path(&state, path)?;

    let outcome = mkdir::mkdir(state.root(), &path).await?;
    state.size_cache().clear();

    Ok((
        StatusCode::CREATED,
        Json(MkdirResponse {
            path: state
                .visible_path(Path::new(&outcome.path))
                .to_string_lossy()
                .into_owned(),
        }),
    ))
}

async fn rename_entry(
    State(state): State<AppState>,
    Query(query): Query<RenameQuery>,
) -> Result<Json<RenameResponse>, AppError> {
    let from = require_query(query.from.as_deref(), "from")?;
    let to = require_query(query.to.as_deref(), "to")?;
    let from = visible_path(&state, from)?;
    let to = visible_path(&state, to)?;

    let outcome = rename::rename(state.root(), &from, &to).await?;
    state.size_cache().clear();

    Ok(Json(RenameResponse {
        from: state
            .visible_path(Path::new(&outcome.from))
            .to_string_lossy()
            .into_owned(),
        to: state
            .visible_path(Path::new(&outcome.to))
            .to_string_lossy()
            .into_owned(),
    }))
}

async fn delete_entry(
    State(state): State<AppState>,
    Query(query): Query<DeleteQuery>,
) -> Result<Json<DeleteResponse>, AppError> {
    let path = require_query(query.path.as_deref(), "path")?;
    let recursive = parse_bool(query.recursive.as_deref(), "recursive")?;
    let path = visible_path(&state, path)?;

    let outcome = delete::delete(state.root(), &path, recursive).await?;
    state.size_cache().clear();

    Ok(Json(DeleteResponse {
        path: state
            .visible_path(Path::new(&outcome.path))
            .to_string_lossy()
            .into_owned(),
        recursive: outcome.recursive,
    }))
}

async fn serve_thumbnail(
    state: &AppState,
    kind: thumbnail::ThumbnailKind,
    query: &ThumbnailQuery,
    headers: &HeaderMap,
) -> Result<Response, AppError> {
    let path = require_query(query.path.as_deref(), "path")?;
    let real = state.resolve_visible_path(path)?;
    let item = thumbnail::generate(state, kind, &real, query.page).await?;
    let if_none_match = headers
        .get(header::IF_NONE_MATCH)
        .and_then(|value| value.to_str().ok());
    thumbnail::response(&item, if_none_match).await
}

async fn thumbnail_video(
    State(state): State<AppState>,
    Query(query): Query<ThumbnailQuery>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    serve_thumbnail(&state, thumbnail::ThumbnailKind::Video, &query, &headers).await
}

async fn thumbnail_image(
    State(state): State<AppState>,
    Query(query): Query<ThumbnailQuery>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    serve_thumbnail(&state, thumbnail::ThumbnailKind::Image, &query, &headers).await
}

async fn thumbnail_pdf(
    State(state): State<AppState>,
    Query(query): Query<ThumbnailQuery>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    serve_thumbnail(&state, thumbnail::ThumbnailKind::Pdf, &query, &headers).await
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_dir).delete(delete_entry))
        .route("/content", get(download_file).put(upload_file))
        .route("/info", get(file_info))
        .route("/mkdir", post(make_dir))
        .route("/rename", post(rename_entry))
        .route("/thumbnail/video", get(thumbnail_video))
        .route("/thumbnail/image", get(thumbnail_image))
        .route("/thumbnail/pdf", get(thumbnail_pdf))
        .route("/watch", get(watch::watch))
}

#[cfg(test)]
mod tests {
    use std::{
        path::PathBuf,
        sync::atomic::{AtomicU64, Ordering},
        time::Duration,
    };

    use axum::{
        Router,
        body::Body,
        http::{Request, StatusCode, header},
        response::Response,
    };
    use tower::ServiceExt;

    use crate::{config::Config, state::AppState};

    static NEXT_DIR: AtomicU64 = AtomicU64::new(0);

    struct TestEnv {
        dir: PathBuf,
        root: PathBuf,
        state: AppState,
    }

    impl TestEnv {
        fn new() -> Self {
            let dir = std::env::temp_dir().join(format!(
                "pocket-files-routes-test-{}-{}",
                std::process::id(),
                NEXT_DIR.fetch_add(1, Ordering::Relaxed)
            ));
            let root = dir.join("root");
            let cache = dir.join("cache");
            std::fs::create_dir_all(&root).unwrap();
            std::fs::create_dir_all(cache.join("thumbnails")).unwrap();
            let state = AppState::new(Config {
                addr: "127.0.0.1:0".parse().unwrap(),
                root: root.clone(),
                root_prefix: PathBuf::from("/"),
                cache_dir: cache,
                thumb_width: 320,
                thumb_cache_limit_bytes: 64 * 1024 * 1024,
                thumb_concurrency: 1,
                thumb_timeout: Duration::from_secs(5),
                thumb_failure_ttl: Duration::from_secs(3600),
                thumb_retry_ttl: Duration::from_secs(60),
                thumb_tmp_ttl: Duration::from_secs(300),
                thumb_prune_interval: Duration::from_secs(600),
                terminal_max_sessions: 4,
            });
            Self { dir, root, state }
        }

        async fn get(&self, name: &str) -> Response {
            let request = Request::builder()
                .uri(format!("/content?path=/{name}"))
                .body(Body::empty())
                .unwrap();
            app(&self.state).oneshot(request).await.unwrap()
        }
    }

    impl Drop for TestEnv {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }

    fn app(state: &AppState) -> Router {
        super::router().with_state(state.clone())
    }

    #[tokio::test]
    async fn active_content_is_sandboxed() {
        for name in ["page.html", "image.svg"] {
            let env = TestEnv::new();
            std::fs::write(env.root.join(name), "<script>alert(1)</script>").unwrap();

            let response = env.get(name).await;

            assert_eq!(response.status(), StatusCode::OK);
            assert_eq!(
                response
                    .headers()
                    .get(header::CONTENT_SECURITY_POLICY)
                    .unwrap()
                    .to_str()
                    .unwrap(),
                "sandbox"
            );
            assert_eq!(
                response
                    .headers()
                    .get(header::X_CONTENT_TYPE_OPTIONS)
                    .unwrap()
                    .to_str()
                    .unwrap(),
                "nosniff"
            );
        }
    }

    #[tokio::test]
    async fn file_info_does_not_expose_real_path() {
        let env = TestEnv::new();
        std::fs::write(env.root.join("notes.txt"), "hi").unwrap();
        let request = Request::builder()
            .uri("/info?path=/notes.txt")
            .body(Body::empty())
            .unwrap();

        let response = app(&env.state).oneshot(request).await.unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        let body = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .unwrap();
        let json: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(json["path"], "/notes.txt");
        assert!(json.get("real_path").is_none());
    }

    #[tokio::test]
    async fn file_info_includes_directory_size() {
        let env = TestEnv::new();
        std::fs::create_dir_all(env.root.join("folder/nested")).unwrap();
        std::fs::write(env.root.join("folder/a.txt"), "123").unwrap();
        std::fs::write(env.root.join("folder/nested/b.txt"), "12345").unwrap();
        let request = Request::builder()
            .uri("/info?path=/folder")
            .body(Body::empty())
            .unwrap();

        let response = app(&env.state).oneshot(request).await.unwrap();

        assert_eq!(response.status(), StatusCode::OK);
        let body = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .unwrap();
        let json: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(json["size"], 8);
    }

    #[tokio::test]
    async fn passive_content_is_not_sandboxed() {
        let env = TestEnv::new();
        std::fs::write(env.root.join("image.png"), [0u8; 4]).unwrap();

        let response = env.get("image.png").await;

        assert_eq!(response.status(), StatusCode::OK);
        assert!(response
            .headers()
            .get(header::CONTENT_SECURITY_POLICY)
            .is_none());
        assert_eq!(
            response
                .headers()
                .get(header::X_CONTENT_TYPE_OPTIONS)
                .unwrap()
                .to_str()
                .unwrap(),
            "nosniff"
        );
    }
}
