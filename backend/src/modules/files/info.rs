use std::{
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

use tokio::fs;

use crate::core::error::AppError;

use super::{
    download::content_type,
    path::{io_error, resolve},
    size::SizeCache,
};

#[derive(Debug)]
pub struct InfoOutcome {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified: Option<u64>,
    pub created: Option<u64>,
    pub accessed: Option<u64>,
    pub mime_type: String,
    pub extension: Option<String>,
}

pub async fn info(
    root: &Path,
    path: &str,
    sizes: &SizeCache,
) -> Result<InfoOutcome, AppError> {
    let requested = resolve(root, path);
    let real = fs::canonicalize(&requested)
        .await
        .map_err(|err| io_error(err, &requested))?;

    if !real.starts_with(root) {
        return Err(AppError::Forbidden(format!(
            "path outside the allowed root: {}",
            requested.display()
        )));
    }

    let metadata = fs::metadata(&real)
        .await
        .map_err(|err| io_error(err, &real))?;

    let is_dir = metadata.is_dir();
    let name = real
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| real.to_string_lossy().into_owned());
    let extension = if is_dir {
        None
    } else {
        real.extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| ext.to_ascii_lowercase())
    };
    let mime_type = if is_dir {
        "inode/directory".to_string()
    } else {
        content_type(&real).to_string()
    };
    let size = if is_dir {
        sizes.get(&real).await
    } else {
        metadata.len()
    };

    Ok(InfoOutcome {
        name,
        path: real.to_string_lossy().into_owned(),
        is_dir,
        size,
        modified: metadata.modified().ok().and_then(to_secs),
        created: metadata.created().ok().and_then(to_secs),
        accessed: metadata.accessed().ok().and_then(to_secs),
        mime_type,
        extension,
    })
}

fn to_secs(time: SystemTime) -> Option<u64> {
    time.duration_since(UNIX_EPOCH)
        .ok()
        .map(|duration| duration.as_secs())
}
