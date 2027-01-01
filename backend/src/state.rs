use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{Arc, Mutex as StdMutex},
};

use tokio::sync::{Mutex, Semaphore};

use crate::{
    config::Config,
    core::error::AppError,
    modules::{cron::dto::CronTask, files::size::SizeCache},
};

pub(crate) type ThumbnailLocks = Arc<StdMutex<HashMap<String, Arc<Mutex<()>>>>>;
pub(crate) type UploadLocks = Arc<StdMutex<HashMap<String, Arc<Mutex<()>>>>>;

#[derive(Clone)]
pub struct AppState {
    config: Arc<Config>,
    cron: Arc<Mutex<HashMap<String, CronTask>>>,
    cron_persist: Arc<Mutex<()>>,
    thumbnail_semaphore: Arc<Semaphore>,
    thumbnail_locks: ThumbnailLocks,
    upload_locks: UploadLocks,
    terminal_sessions: Arc<Semaphore>,
    size_cache: SizeCache,
}

impl AppState {
    pub fn new(config: Config) -> Self {
        let thumbnail_semaphore = Arc::new(Semaphore::new(config.thumb_concurrency));
        let terminal_sessions = Arc::new(Semaphore::new(config.terminal_max_sessions));
        let cron_tasks = load_cron_tasks(&config);
        Self {
            config: Arc::new(config),
            cron: Arc::new(Mutex::new(cron_tasks)),
            cron_persist: Arc::new(Mutex::new(())),
            thumbnail_semaphore,
            thumbnail_locks: Arc::new(StdMutex::new(HashMap::new())),
            upload_locks: Arc::new(StdMutex::new(HashMap::new())),
            terminal_sessions,
            size_cache: SizeCache::new(),
        }
    }

    pub fn root(&self) -> &Path {
        &self.config.root
    }

    pub fn config(&self) -> &Config {
        &self.config
    }

    pub fn visible_path(&self, path: &Path) -> PathBuf {
        self.config.visible_path(path)
    }

    pub fn resolve_visible_path(&self, path: &str) -> Result<PathBuf, AppError> {
        self.config.resolve_visible_path(path)
    }

    pub fn cron(&self) -> &Arc<Mutex<HashMap<String, CronTask>>> {
        &self.cron
    }

    pub fn cron_persist(&self) -> &Arc<Mutex<()>> {
        &self.cron_persist
    }

    pub fn thumbnail_semaphore(&self) -> &Arc<Semaphore> {
        &self.thumbnail_semaphore
    }

    pub fn thumbnail_locks(&self) -> &ThumbnailLocks {
        &self.thumbnail_locks
    }

    pub fn upload_locks(&self) -> &UploadLocks {
        &self.upload_locks
    }

    pub fn terminal_sessions(&self) -> &Arc<Semaphore> {
        &self.terminal_sessions
    }

    pub fn size_cache(&self) -> &SizeCache {
        &self.size_cache
    }
}

fn load_cron_tasks(config: &Config) -> HashMap<String, CronTask> {
    let path = config.cache_dir().join("cron-tasks.json");
    let Ok(content) = std::fs::read_to_string(&path) else {
        return HashMap::new();
    };
    let tasks: Vec<CronTask> = serde_json::from_str(&content).unwrap_or_default();
    tasks
        .into_iter()
        .map(|task| (task.name.clone(), task))
        .collect()
}
