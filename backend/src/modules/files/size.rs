use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex as StdMutex, MutexGuard},
    time::{Duration, Instant},
};

use tokio::sync::Semaphore;

const SIZE_CACHE_TTL: Duration = Duration::from_secs(60);

static SIZE_SEMAPHORE: Semaphore = Semaphore::const_new(1);

struct CachedSize {
    size: u64,
    at: Instant,
}

struct SizeCacheInner {
    entries: HashMap<PathBuf, CachedSize>,
    generation: u64,
}

#[derive(Clone)]
pub(crate) struct SizeCache {
    inner: Arc<StdMutex<SizeCacheInner>>,
}

impl SizeCache {
    pub(crate) fn new() -> Self {
        Self {
            inner: Arc::new(StdMutex::new(SizeCacheInner {
                entries: HashMap::new(),
                generation: 0,
            })),
        }
    }

    pub(crate) fn clear(&self) {
        let mut inner = self.inner();
        inner.entries.clear();
        inner.generation = inner.generation.wrapping_add(1);
    }

    pub(super) async fn get(&self, path: &Path) -> u64 {
        if let Some(size) = self.cached(path) {
            return size;
        }

        let Ok(_permit) = SIZE_SEMAPHORE.acquire().await else {
            return 0;
        };

        let (generation, cached) = {
            let inner = self.inner();
            let cached = inner
                .entries
                .get(path)
                .filter(|entry| entry.at.elapsed() < SIZE_CACHE_TTL)
                .map(|entry| entry.size);
            (inner.generation, cached)
        };
        if let Some(size) = cached {
            return size;
        }

        let target = path.to_path_buf();
        let size = tokio::task::spawn_blocking(move || directory_size_sync(&target))
            .await
            .unwrap_or(0);

        let mut inner = self.inner();
        if inner.generation == generation {
            inner
                .entries
                .retain(|_, entry| entry.at.elapsed() < SIZE_CACHE_TTL);
            inner.entries.insert(
                path.to_path_buf(),
                CachedSize {
                    size,
                    at: Instant::now(),
                },
            );
        }
        size
    }

    fn cached(&self, path: &Path) -> Option<u64> {
        let inner = self.inner();
        inner
            .entries
            .get(path)
            .filter(|entry| entry.at.elapsed() < SIZE_CACHE_TTL)
            .map(|entry| entry.size)
    }

    fn inner(&self) -> MutexGuard<'_, SizeCacheInner> {
        self.inner.lock().unwrap_or_else(|err| err.into_inner())
    }
}

fn directory_size_sync(path: &Path) -> u64 {
    let mut total: u64 = 0;
    let mut pending = vec![path.to_path_buf()];

    while let Some(dir) = pending.pop() {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries {
            let Ok(entry) = entry else {
                continue;
            };
            let Ok(file_type) = entry.file_type() else {
                continue;
            };
            if file_type.is_dir() {
                pending.push(entry.path());
            } else if file_type.is_file()
                && let Ok(metadata) = entry.metadata()
            {
                total = total.saturating_add(metadata.len());
            }
        }
    }

    total
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn cache_reuses_and_clears() {
        let dir = std::env::temp_dir().join(format!(
            "mini-control-size-test-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("file.txt"), "123").unwrap();

        let cache = SizeCache::new();
        assert_eq!(cache.get(&dir).await, 3);
        std::fs::write(dir.join("file.txt"), "12345").unwrap();
        assert_eq!(cache.get(&dir).await, 3);
        cache.clear();
        assert_eq!(cache.get(&dir).await, 5);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
