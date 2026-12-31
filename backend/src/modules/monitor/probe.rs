use std::{
    sync::OnceLock,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use ureq::Agent;
use url::Url;

pub(super) const MAX_URLS: usize = 100;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);
const ERROR_LIMIT: usize = 200;

#[derive(Serialize)]
pub(super) struct CheckResult {
    pub(super) url: String,
    pub(super) online: bool,
    pub(super) status: Option<u16>,
    pub(super) response_ms: Option<u64>,
    pub(super) checked_at: u64,
    pub(super) error: Option<String>,
}

impl CheckResult {
    pub(super) fn offline(url: String, error: String) -> Self {
        Self {
            url,
            online: false,
            status: None,
            response_ms: None,
            checked_at: now_millis(),
            error: Some(error.chars().take(ERROR_LIMIT).collect()),
        }
    }
}

static AGENT: OnceLock<Agent> = OnceLock::new();

pub(super) fn agent() -> &'static Agent {
    AGENT.get_or_init(|| {
        Agent::config_builder()
            .timeout_global(Some(REQUEST_TIMEOUT))
            .http_status_as_error(false)
            .user_agent("mini-control-termux")
            .build()
            .into()
    })
}

pub(super) fn validate_url(input: &str) -> Result<Url, String> {
    let url = Url::parse(input.trim()).map_err(|_| "URL no válida".to_string())?;
    if url.scheme() != "http" && url.scheme() != "https" {
        return Err("Solo se admiten URLs http o https".to_string());
    }
    if url.host_str().is_none() {
        return Err("La URL no tiene host".to_string());
    }
    Ok(url)
}

pub(super) fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

pub(super) fn probe(url: &str) -> CheckResult {
    let parsed = match validate_url(url) {
        Ok(parsed) => parsed,
        Err(error) => return CheckResult::offline(url.to_string(), error),
    };

    let started = Instant::now();
    match agent().get(parsed.as_str()).call() {
        Ok(response) => {
            let status = response.status().as_u16();
            let online = status < 500;
            CheckResult {
                url: url.to_string(),
                online,
                status: Some(status),
                response_ms: Some(started.elapsed().as_millis() as u64),
                checked_at: now_millis(),
                error: if online {
                    None
                } else {
                    Some(format!("HTTP {status}"))
                },
            }
        }
        Err(error) => {
            CheckResult::offline(url.to_string(), error.to_string())
        }
    }
}

pub(super) async fn check_many(urls: Vec<String>) -> Vec<CheckResult> {
    let handles: Vec<_> = urls
        .into_iter()
        .map(|url| {
            let original = url.clone();
            (
                original,
                tokio::task::spawn_blocking(move || probe(&url)),
            )
        })
        .collect();

    let mut results = Vec::with_capacity(handles.len());
    for (url, handle) in handles {
        match handle.await {
            Ok(result) => results.push(result),
            Err(_) => results.push(CheckResult::offline(
                url,
                "No se pudo completar la comprobación".to_string(),
            )),
        }
    }
    results
}

#[cfg(test)]
mod tests {
    use super::{probe, validate_url};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    #[test]
    fn validates_http_urls() {
        assert!(validate_url("http://192.168.1.10:8080").is_ok());
        assert!(validate_url("https://example.com/app").is_ok());
        assert!(validate_url("ftp://example.com").is_err());
        assert!(validate_url("javascript:alert(1)").is_err());
        assert!(validate_url("not a url").is_err());
    }

    #[tokio::test]
    async fn probes_http_status_and_response_time() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind test server");
        let addr = listener.local_addr().expect("server address");
        let server = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.expect("accept");
            let mut buffer = [0u8; 1024];
            let _ = stream.read(&mut buffer).await;
            let _ = stream
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                .await;
        });

        let url = format!("http://{addr}");
        let result = tokio::task::spawn_blocking(move || probe(&url))
            .await
            .expect("probe task");
        server.await.expect("server task");

        assert!(result.online);
        assert_eq!(result.status, Some(200));
        assert!(result.response_ms.is_some());
        assert!(result.error.is_none());
    }

    #[test]
    fn reports_invalid_url_as_offline() {
        let result = probe("ftp://example.com");
        assert!(!result.online);
        assert!(result.status.is_none());
        assert!(result.error.is_some());
    }
}
