use std::{
    path::{Path, PathBuf},
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};

use bytes::Bytes;
use futures_util::Stream;
use tokio::{
    fs::{self, File},
    io::{AsyncReadExt, AsyncWriteExt},
    sync::{Mutex, OwnedMutexGuard},
};
use tokio_util::io::StreamReader;

use crate::{core::error::AppError, state::UploadLocks};

use super::{
    download::content_etag,
    path::{io_error, resolve_parent},
};

const MAX_UPLOAD_BYTES: u64 = 512 * 1024 * 1024;
const TEMP_MAX_AGE_SECS: u64 = 300;

#[derive(Debug)]
pub struct UploadOutcome {
    pub path: String,
    pub size: u64,
    pub overwritten: bool,
    pub etag: Option<String>,
}

pub async fn upload<S>(
    root: &Path,
    path: &str,
    overwrite: bool,
    if_match: Option<&str>,
    locks: &UploadLocks,
    body: S,
) -> Result<UploadOutcome, AppError>
where
    S: Stream<Item = Result<Bytes, std::io::Error>> + Send + 'static,
{
    let (parent, name) = resolve_parent(root, path).await?;
    let destination = parent.join(&name);
    let _lock = lock_destination(locks, &destination).await;

    let existing = match fs::symlink_metadata(&destination).await {
        Ok(metadata) => Some(metadata),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => None,
        Err(err) => return Err(io_error(err, &destination)),
    };

    if let Some(metadata) = &existing {
        if metadata.is_dir() {
            return Err(AppError::Conflict(format!(
                "path is a directory: {}",
                destination.display()
            )));
        }
        if !overwrite {
            return Err(AppError::Conflict(format!(
                "path already exists: {}",
                destination.display()
            )));
        }
    }

    if let Some(expected) = if_match {
        let current = existing_etag(&destination).await;
        let matches = current.is_some_and(|etag| {
            expected
                .split(',')
                .map(str::trim)
                .any(|candidate| {
                    candidate == "*"
                        || candidate.strip_prefix("W/").unwrap_or(candidate) == etag
                })
        });
        if !matches {
            return Err(AppError::Conflict(
                "file changed on disk: reload before saving".to_string(),
            ));
        }
    }

    let overwritten = existing.is_some();
    cleanup_stale_temps(&parent, &name).await;
    let temp = temp_path(&parent, &name);

    let result = write_temp(&temp, body).await;
    let size = match result {
        Ok(size) => size,
        Err(err) => {
            let _ = fs::remove_file(&temp).await;
            return Err(err);
        }
    };

    fs::rename(&temp, &destination)
        .await
        .map_err(|err| io_error(err, &destination))?;

    Ok(UploadOutcome {
        path: destination.to_string_lossy().into_owned(),
        size,
        overwritten,
        etag: existing_etag(&destination).await,
    })
}

async fn lock_destination(locks: &UploadLocks, destination: &Path) -> UploadLock {
    let key = destination.to_string_lossy().into_owned();
    let lock = {
        let mut map = locks.lock().unwrap_or_else(|err| err.into_inner());
        map.entry(key.clone())
            .or_insert_with(|| Arc::new(Mutex::new(())))
            .clone()
    };
    let mut upload_lock = UploadLock {
        locks: locks.clone(),
        key,
        guard: None,
    };
    upload_lock.guard = Some(lock.lock_owned().await);
    upload_lock
}

struct UploadLock {
    locks: UploadLocks,
    key: String,
    guard: Option<OwnedMutexGuard<()>>,
}

impl Drop for UploadLock {
    fn drop(&mut self) {
        drop(self.guard.take());
        let mut locks = self.locks.lock().unwrap_or_else(|err| err.into_inner());
        if locks
            .get(&self.key)
            .is_some_and(|entry| Arc::strong_count(entry) == 1)
        {
            locks.remove(&self.key);
        }
    }
}

async fn existing_etag(destination: &Path) -> Option<String> {
    let canonical = fs::canonicalize(destination).await.ok()?;
    let metadata = fs::metadata(&canonical).await.ok()?;
    if metadata.is_dir() {
        return None;
    }
    let modified_nanos = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    Some(content_etag(&canonical, modified_nanos, metadata.len()))
}

async fn write_temp<S>(temp: &Path, body: S) -> Result<u64, AppError>
where
    S: Stream<Item = Result<Bytes, std::io::Error>> + Send + 'static,
{
    let mut file = File::create_new(temp)
        .await
        .map_err(|err| io_error(err, temp))?;
    let mut reader = std::pin::pin!(StreamReader::new(body));
    let mut buffer = [0u8; 65536];
    let mut size: u64 = 0;

    loop {
        let read = reader
            .read(&mut buffer)
            .await
            .map_err(|err| io_error(err, temp))?;
        if read == 0 {
            break;
        }
        size += read as u64;
        if size > MAX_UPLOAD_BYTES {
            return Err(AppError::BadRequest("file too large".to_string()));
        }
        file.write_all(&buffer[..read])
            .await
            .map_err(|err| io_error(err, temp))?;
    }

    file.flush().await.map_err(|err| io_error(err, temp))?;
    drop(file);
    Ok(size)
}

async fn cleanup_stale_temps(parent: &Path, name: &str) {
    let prefix = format!(".{name}.upload-");
    let Ok(mut entries) = fs::read_dir(parent).await else {
        return;
    };
    while let Ok(Some(entry)) = entries.next_entry().await {
        if !entry.file_name().to_string_lossy().starts_with(&prefix) {
            continue;
        }
        let stale = entry
            .metadata()
            .await
            .ok()
            .and_then(|metadata| metadata.modified().ok())
            .and_then(|modified| modified.elapsed().ok())
            .is_some_and(|age| age.as_secs() > TEMP_MAX_AGE_SECS);
        if stale {
            let _ = fs::remove_file(entry.path()).await;
        }
    }
}

fn temp_path(parent: &Path, name: &str) -> PathBuf {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);

    parent.join(format!(".{name}.upload-{}-{stamp}", std::process::id()))
}

#[cfg(test)]
mod tests {
    use std::{
        collections::HashMap,
        path::PathBuf,
        sync::{
            atomic::{AtomicU64, Ordering},
            Arc, Mutex as StdMutex,
        },
        time::Duration,
    };

    use bytes::Bytes;
    use futures_util::stream;
    use tokio::sync::{oneshot, Notify};

    use crate::{core::error::AppError, state::UploadLocks};

    use super::{existing_etag, upload};

    static NEXT_DIR: AtomicU64 = AtomicU64::new(0);

    struct TestEnv {
        dir: PathBuf,
        root: PathBuf,
        locks: UploadLocks,
    }

    impl TestEnv {
        fn new() -> Self {
            let dir = std::env::temp_dir().join(format!(
                "pocket-upload-test-{}-{}",
                std::process::id(),
                NEXT_DIR.fetch_add(1, Ordering::Relaxed)
            ));
            let root = dir.join("root");
            std::fs::create_dir_all(&root).unwrap();
            Self {
                dir,
                root,
                locks: Arc::new(StdMutex::new(HashMap::new())),
            }
        }
    }

    impl Drop for TestEnv {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }

    #[tokio::test]
    async fn if_match_uploads_are_serialized_per_path() {
        let env = TestEnv::new();
        let file = env.root.join("doc.txt");
        std::fs::write(&file, b"old").unwrap();
        let etag = existing_etag(&file).await.unwrap();

        let (started_tx, started_rx) = oneshot::channel();
        let release = Arc::new(Notify::new());
        let first_release = release.clone();
        let first_body = stream::once(async move {
            let _ = started_tx.send(());
            first_release.notified().await;
            Ok::<Bytes, std::io::Error>(Bytes::from_static(b"first"))
        });
        let first = {
            let root = env.root.clone();
            let locks = env.locks.clone();
            let etag = etag.clone();
            tokio::spawn(async move {
                upload(&root, "doc.txt", true, Some(&etag), &locks, first_body).await
            })
        };
        started_rx.await.unwrap();

        let mut second = {
            let root = env.root.clone();
            let locks = env.locks.clone();
            let etag = etag.clone();
            tokio::spawn(async move {
                upload(
                    &root,
                    "doc.txt",
                    true,
                    Some(&etag),
                    &locks,
                    stream::once(async {
                        Ok::<Bytes, std::io::Error>(Bytes::from_static(b"second"))
                    }),
                )
                .await
            })
        };
        assert!(
            tokio::time::timeout(Duration::from_millis(100), &mut second)
                .await
                .is_err()
        );

        release.notify_one();
        let first_outcome = first.await.unwrap().unwrap();
        assert!(first_outcome.overwritten);
        assert_eq!(std::fs::read(&file).unwrap(), b"first");

        let second_outcome = second.await.unwrap();
        assert!(matches!(second_outcome, Err(AppError::Conflict(_))));
        assert_eq!(std::fs::read(&file).unwrap(), b"first");
        assert!(env.locks.lock().unwrap().is_empty());
    }
}
