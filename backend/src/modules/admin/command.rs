use std::{process::Stdio, time::Duration};

use tokio::{process::Command, time::timeout};

use crate::core::error::AppError;

const COMMAND_TIMEOUT: Duration = Duration::from_secs(15);

pub(super) async fn run(program: &str, args: &[&str]) -> Result<String, AppError> {
    let result = timeout(
        COMMAND_TIMEOUT,
        Command::new(program)
            .args(args)
            .env("NO_COLOR", "1")
            .stdin(Stdio::null())
            .kill_on_drop(true)
            .output(),
    )
    .await
    .map_err(|_| AppError::Unavailable(format!("{program} timed out")))?;

    let output = match result {
        Ok(output) => output,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            return Err(AppError::Unavailable(format!("{program} is not installed")));
        }
        Err(err) => {
            return Err(AppError::Internal(format!(
                "failed to run {program}: {err}"
            )));
        }
    };

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let message = if !stderr.is_empty() {
            stderr
        } else if !stdout.is_empty() {
            stdout
        } else {
            format!("{program} exited with {}", output.status)
        };
        let message: String = message.chars().take(500).collect();
        return Err(AppError::BadRequest(message));
    }

    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}
