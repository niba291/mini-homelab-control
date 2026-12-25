use std::path::Path;

use tokio::fs;

use crate::core::error::AppError;

use super::path::{entry_exists, io_error, resolve_parent};

#[derive(Debug)]
pub struct RenameOutcome {
    pub from: String,
    pub to: String,
}

pub async fn rename(root: &Path, from: &str, to: &str) -> Result<RenameOutcome, AppError> {
    let (source_parent, source_name) = resolve_parent(root, from).await?;
    let (dest_parent, dest_name) = resolve_parent(root, to).await?;

    let source = source_parent.join(&source_name);
    let destination = dest_parent.join(&dest_name);

    fs::symlink_metadata(&source)
        .await
        .map_err(|err| io_error(err, &source))?;

    if entry_exists(&destination).await? {
        return Err(AppError::Conflict(format!(
            "path already exists: {}",
            destination.display()
        )));
    }

    move_path(&source, &destination)
        .await
        .map_err(|err| io_error(err, &source))?;

    Ok(RenameOutcome {
        from: source.to_string_lossy().into_owned(),
        to: destination.to_string_lossy().into_owned(),
    })
}

async fn move_path(source: &Path, destination: &Path) -> std::io::Result<()> {
    match fs::rename(source, destination).await {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == std::io::ErrorKind::CrossesDevices => {
            if let Err(copy_err) = copy_recursive(source, destination).await {
                let _ = remove_recursive(destination).await;
                return Err(copy_err);
            }
            remove_recursive(source).await
        }
        Err(err) => Err(err),
    }
}

async fn copy_recursive(source: &Path, destination: &Path) -> std::io::Result<()> {
    let mut stack = vec![(source.to_path_buf(), destination.to_path_buf())];

    while let Some((current, target)) = stack.pop() {
        let metadata = fs::symlink_metadata(&current).await?;
        let file_type = metadata.file_type();

        if file_type.is_symlink() {
            let link_target = fs::read_link(&current).await?;
            #[cfg(unix)]
            std::os::unix::fs::symlink(&link_target, &target)?;
            #[cfg(not(unix))]
            {
                let _ = link_target;
                return Err(std::io::Error::new(
                    std::io::ErrorKind::Unsupported,
                    "symlink copy is only supported on unix",
                ));
            }
            continue;
        }

        if file_type.is_dir() {
            fs::create_dir(&target).await?;
            let mut entries = fs::read_dir(&current).await?;
            while let Some(entry) = entries.next_entry().await? {
                stack.push((entry.path(), target.join(entry.file_name())));
            }
            fs::set_permissions(&target, metadata.permissions()).await?;
            continue;
        }

        fs::copy(&current, &target).await?;
        fs::set_permissions(&target, metadata.permissions()).await?;
    }

    Ok(())
}

async fn remove_recursive(path: &Path) -> std::io::Result<()> {
    let metadata = fs::symlink_metadata(path).await?;
    if metadata.is_dir() && !metadata.file_type().is_symlink() {
        fs::remove_dir_all(path).await
    } else {
        fs::remove_file(path).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::MetadataExt;

    fn test_dir(prefix: &str) -> std::path::PathBuf {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "mini-control-{prefix}-{}-{stamp}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn move_path_moves_file_on_same_device() {
        let dir = test_dir("rename-same");
        let source = dir.join("a.txt");
        let destination = dir.join("b.txt");
        std::fs::write(&source, "hola").unwrap();

        move_path(&source, &destination).await.unwrap();

        assert!(!source.exists());
        assert_eq!(std::fs::read_to_string(&destination).unwrap(), "hola");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn move_path_crosses_devices_when_available() {
        let shm = Path::new("/dev/shm");
        if !shm.is_dir() {
            return;
        }
        let dir = test_dir("rename-cross");
        let target_dir = shm.join(format!(
            "mini-control-rename-cross-{}",
            std::process::id()
        ));
        if std::fs::metadata(&dir).unwrap().dev()
            == std::fs::metadata(shm).unwrap().dev()
        {
            let _ = std::fs::remove_dir_all(&dir);
            return;
        }
        std::fs::create_dir_all(&target_dir).unwrap();
        let source = dir.join("sub");
        std::fs::create_dir_all(source.join("inner")).unwrap();
        std::fs::write(source.join("inner").join("b.txt"), "datos").unwrap();
        let destination = target_dir.join("sub");

        move_path(&source, &destination).await.unwrap();

        assert!(!source.exists());
        assert_eq!(
            std::fs::read_to_string(destination.join("inner").join("b.txt")).unwrap(),
            "datos"
        );
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&target_dir);
    }
}
