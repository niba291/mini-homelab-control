use std::{
    cmp::Ordering,
    fs::Metadata,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

use futures_util::{StreamExt, stream};
use tokio::fs;

use crate::core::error::AppError;

use super::{
    path::{io_error, resolve},
    thumbnail::ThumbnailKind,
};

pub const DEFAULT_PAGE_SIZE: usize = 200;

pub const MAX_PAGE_SIZE: usize = 1000;

const SIZE_CONCURRENCY: usize = 8;

#[derive(Debug, Clone, Copy)]
pub struct Pagination {
    pub page: usize,
    pub size: usize,
}

impl Pagination {
    pub fn new(page: Option<usize>, page_size: Option<usize>) -> Self {
        Self {
            page: page.unwrap_or(1).max(1),
            size: page_size
                .unwrap_or(DEFAULT_PAGE_SIZE)
                .clamp(1, MAX_PAGE_SIZE),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SortKey {
    Name,
    Size,
    Date,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SortDir {
    Asc,
    Desc,
}

impl SortKey {
    fn default_dir(self) -> SortDir {
        match self {
            SortKey::Name => SortDir::Asc,
            SortKey::Size | SortKey::Date => SortDir::Desc,
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Sort {
    pub key: SortKey,
    pub dir: SortDir,
}

impl Sort {
    pub fn new(key: Option<&str>, order: Option<&str>) -> Result<Self, AppError> {
        let key = match key.map(str::to_ascii_lowercase).as_deref() {
            None | Some("name") => SortKey::Name,
            Some("size") => SortKey::Size,
            Some("date") | Some("modified") | Some("mtime") => SortKey::Date,
            Some(other) => {
                return Err(AppError::BadRequest(format!(
                    "invalid `sort` value: {other} (expected name, size or date)"
                )))
            }
        };

        let dir = match order.map(str::to_ascii_lowercase).as_deref() {
            Some("asc") => SortDir::Asc,
            Some("desc") => SortDir::Desc,
            None => key.default_dir(),
            Some(other) => {
                return Err(AppError::BadRequest(format!(
                    "invalid `order` value: {other} (expected asc or desc)"
                )))
            }
        };

        Ok(Self { key, dir })
    }
}

#[derive(Debug)]
pub struct DirEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified: Option<u64>,
    pub thumbnail_type: Option<&'static str>,
}

#[derive(Debug)]
pub struct ListOutcome {
    pub path: String,
    pub entries: Vec<DirEntry>,
    pub total: usize,
    pub page: usize,
    pub page_size: usize,
    pub has_more: bool,
}

async fn directory_size(path: &Path) -> u64 {
    let mut total: u64 = 0;
    let mut pending = vec![path.to_path_buf()];

    while let Some(dir) = pending.pop() {
        let Ok(mut entries) = fs::read_dir(&dir).await else {
            continue;
        };
        loop {
            let entry = match entries.next_entry().await {
                Ok(Some(entry)) => entry,
                _ => break,
            };
            let Ok(metadata) = fs::symlink_metadata(entry.path()).await else {
                continue;
            };
            if metadata.is_dir() {
                pending.push(entry.path());
            } else if metadata.is_file() {
                total = total.saturating_add(metadata.len());
            }
        }
    }

    total
}

async fn fill_directory_sizes(entries: &mut [PendingEntry]) {
    let targets: Vec<(usize, PathBuf)> = entries
        .iter()
        .enumerate()
        .filter(|(_, entry)| entry.is_dir && entry.dir_size.is_none())
        .map(|(index, entry)| (index, entry.path.clone()))
        .collect();
    let sizes = stream::iter(targets)
        .map(|(index, path)| async move { (index, directory_size(&path).await) })
        .buffered(SIZE_CONCURRENCY)
        .collect::<Vec<_>>()
        .await;

    for (index, size) in sizes {
        entries[index].dir_size = Some(size);
    }
}

async fn followed_metadata(root: &Path, path: &Path) -> Option<Metadata> {
    let metadata = fs::symlink_metadata(path).await.ok()?;
    if !metadata.file_type().is_symlink() {
        return Some(metadata);
    }
    let target = fs::canonicalize(path).await.ok()?;
    if !target.starts_with(root) {
        return Some(metadata);
    }
    fs::metadata(&target).await.ok().or(Some(metadata))
}

struct PendingEntry {
    name: String,
    name_lower: String,
    path: PathBuf,
    is_dir: bool,
    metadata: Option<Metadata>,
    dir_size: Option<u64>,
}

impl PendingEntry {
    fn size(&self) -> u64 {
        match &self.metadata {
            Some(metadata) if metadata.is_dir() => self.dir_size.unwrap_or(0),
            Some(metadata) => metadata.len(),
            None => 0,
        }
    }

    fn modified(&self) -> u64 {
        self.metadata
            .as_ref()
            .and_then(|metadata| metadata.modified().ok())
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_secs())
            .unwrap_or(0)
    }
}

pub async fn list(
    root: &Path,
    path: Option<&str>,
    pagination: Pagination,
    sort: Sort,
    query: Option<&str>,
) -> Result<ListOutcome, AppError> {
    let requested = match path.filter(|path| !path.is_empty()) {
        Some(path) => resolve(root, path),
        None => root.to_path_buf(),
    };

    let dir = fs::canonicalize(&requested)
        .await
        .map_err(|err| io_error(err, &requested))?;

    if !dir.starts_with(root) {
        return Err(AppError::Forbidden(format!(
            "path outside the allowed root: {}",
            requested.display()
        )));
    }

    let metadata = fs::metadata(&dir)
        .await
        .map_err(|err| io_error(err, &dir))?;

    if !metadata.is_dir() {
        return Err(AppError::BadRequest(format!(
            "not a directory: {}",
            dir.display()
        )));
    }

    let mut read_dir = fs::read_dir(&dir).await.map_err(|err| io_error(err, &dir))?;
    let mut pending = Vec::new();

    while let Some(entry) = read_dir
        .next_entry()
        .await
        .map_err(|err| io_error(err, &dir))?
    {
        let file_type = entry
            .file_type()
            .await
            .map_err(|err| io_error(err, &entry.path()))?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        let is_dir = if file_type.is_symlink() {
            followed_metadata(root, &path)
                .await
                .is_some_and(|metadata| metadata.is_dir())
        } else {
            file_type.is_dir()
        };

        pending.push(PendingEntry {
            name_lower: name.to_lowercase(),
            name,
            path,
            is_dir,
            metadata: None,
            dir_size: None,
        });
    }

    if let Some(query) = query.filter(|value| !value.is_empty()) {
        let needle = query.to_lowercase();
        pending.retain(|entry| entry.name_lower.contains(&needle));
    }

    if sort.key != SortKey::Name {
        let paths: Vec<PathBuf> = pending.iter().map(|entry| entry.path.clone()).collect();
        let metadata = stream::iter(paths)
            .map(|path| async move { followed_metadata(root, &path).await })
            .buffered(32)
            .collect::<Vec<_>>()
            .await;
        for (entry, entry_metadata) in pending.iter_mut().zip(metadata) {
            entry.metadata = entry_metadata;
        }
    }

    if sort.key == SortKey::Size {
        fill_directory_sizes(&mut pending).await;
    }

    pending.sort_by(|a, b| compare(a, b, sort));

    let total = pending.len();
    let start = pagination
        .page
        .saturating_sub(1)
        .saturating_mul(pagination.size)
        .min(total);
    let end = start.saturating_add(pagination.size).min(total);
    let has_more = end < total;

    let mut page_entries: Vec<PendingEntry> = pending
        .into_iter()
        .skip(start)
        .take(end - start)
        .collect();
    if sort.key != SortKey::Size {
        fill_directory_sizes(&mut page_entries).await;
    }
    let page_paths: Vec<PathBuf> = page_entries
        .iter()
        .map(|entry| entry.path.clone())
        .collect();
    let fetched = stream::iter(page_paths)
        .map(|path| async move { followed_metadata(root, &path).await })
        .buffered(32)
        .collect::<Vec<_>>()
        .await;
    let entries = page_entries
        .into_iter()
        .zip(fetched)
        .map(|(mut entry, fetched_metadata)| {
            let metadata = entry.metadata.take().or(fetched_metadata);
            describe(entry, metadata)
        })
        .collect();

    Ok(ListOutcome {
        path: dir.to_string_lossy().into_owned(),
        entries,
        total,
        page: pagination.page,
        page_size: pagination.size,
        has_more,
    })
}

fn compare(a: &PendingEntry, b: &PendingEntry, sort: Sort) -> Ordering {
    let by_kind = b.is_dir.cmp(&a.is_dir);
    if by_kind != Ordering::Equal {
        return by_kind;
    }

    let by_key = match sort.key {
        SortKey::Name => a.name_lower.cmp(&b.name_lower),
        SortKey::Size => a.size().cmp(&b.size()),
        SortKey::Date => a.modified().cmp(&b.modified()),
    };

    let by_key = match sort.dir {
        SortDir::Asc => by_key,
        SortDir::Desc => by_key.reverse(),
    };

    by_key.then_with(|| a.name_lower.cmp(&b.name_lower))
}

fn describe(entry: PendingEntry, metadata: Option<Metadata>) -> DirEntry {

    let is_dir = metadata
        .as_ref()
        .map(|metadata| metadata.is_dir())
        .unwrap_or(entry.is_dir);

    let thumbnail_type = if is_dir {
        None
    } else {
        ThumbnailKind::from_extension(entry.path.extension().and_then(|ext| ext.to_str()))
            .map(ThumbnailKind::as_str)
    };

    DirEntry {
        name: entry.name,
        path: entry.path.to_string_lossy().into_owned(),
        is_dir,
        size: if is_dir {
            entry.dir_size.unwrap_or(0)
        } else {
            metadata.as_ref().map_or(0, |metadata| metadata.len())
        },
        modified: metadata
            .as_ref()
            .and_then(|metadata| metadata.modified().ok())
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_secs()),
        thumbnail_type,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn directories_report_recursive_size() {
        let dir = std::env::temp_dir().join(format!(
            "mini-control-list-size-test-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("nested/deep")).unwrap();
        std::fs::write(dir.join("nested/a.txt"), "123").unwrap();
        std::fs::write(dir.join("nested/deep/b.txt"), "12345").unwrap();
        std::fs::write(dir.join("file.txt"), "1234567").unwrap();

        let outcome = list(
            &dir,
            None,
            Pagination::new(None, None),
            Sort::new(Some("size"), Some("desc")).unwrap(),
            None,
        )
        .await
        .unwrap();

        let nested = outcome
            .entries
            .iter()
            .find(|entry| entry.name == "nested")
            .unwrap();
        let file = outcome
            .entries
            .iter()
            .find(|entry| entry.name == "file.txt")
            .unwrap();
        assert_eq!(nested.size, 8);
        assert_eq!(file.size, 7);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn query_filters_by_name() {
        let dir = std::env::temp_dir().join(format!(
            "mini-control-list-test-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("nota.txt"), "x").unwrap();
        std::fs::write(dir.join("foto.jpg"), "y").unwrap();

        let outcome = list(
            &dir,
            None,
            Pagination::new(None, None),
            Sort::new(None, None).unwrap(),
            Some("NOTA"),
        )
        .await
        .unwrap();

        assert_eq!(outcome.total, 1);
        assert_eq!(outcome.entries[0].name, "nota.txt");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn symlink_directory_inside_root_is_listed_as_directory() {
        let base = std::env::temp_dir().join(format!(
            "mini-control-list-symlink-test-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&base);
        let root_path = base.join("root");
        let outside = base.join("outside");
        std::fs::create_dir_all(root_path.join("real")).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        let root = std::fs::canonicalize(&root_path).unwrap();
        std::os::unix::fs::symlink(root.join("real"), root.join("link")).unwrap();
        std::os::unix::fs::symlink(&outside, root.join("escape")).unwrap();

        let outcome = list(
            &root,
            None,
            Pagination::new(None, None),
            Sort::new(None, None).unwrap(),
            None,
        )
        .await
        .unwrap();

        let link = outcome.entries.iter().find(|entry| entry.name == "link").unwrap();
        let escape = outcome.entries.iter().find(|entry| entry.name == "escape").unwrap();
        assert!(link.is_dir);
        assert!(!escape.is_dir);
        let _ = std::fs::remove_dir_all(&base);
    }
}
