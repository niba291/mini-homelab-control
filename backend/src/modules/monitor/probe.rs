use std::{
    io,
    net::IpAddr,
    sync::OnceLock,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use tokio::sync::Semaphore;
use ureq::{
    Agent,
    config::Config,
    http::Uri,
    unversioned::{
        resolver::{DefaultResolver, ResolvedSocketAddrs, Resolver},
        transport::{DefaultConnector, NextTimeout},
    },
};
use url::{Host, Url};

pub(super) const MAX_URLS: usize = 100;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);
const ERROR_LIMIT: usize = 200;
const PROBE_CONCURRENCY: usize = 8;

static PROBE_SEMAPHORE: Semaphore = Semaphore::const_new(PROBE_CONCURRENCY);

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

#[derive(Debug)]
struct SafeResolver;

impl Resolver for SafeResolver {
    fn resolve(
        &self,
        uri: &Uri,
        config: &Config,
        timeout: NextTimeout,
    ) -> Result<ResolvedSocketAddrs, ureq::Error> {
        if !matches!(uri.scheme_str(), Some("http" | "https")) {
            return Err(ureq::Error::BadUri(format!("unsupported scheme: {uri}")));
        }

        let addrs = DefaultResolver::default().resolve(uri, config, timeout)?;
        if addrs.iter().any(|addr| is_blocked_ip(addr.ip())) {
            return Err(ureq::Error::Io(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "destino no permitido",
            )));
        }
        Ok(addrs)
    }
}

fn build_agent(resolver: impl Resolver) -> Agent {
    let config = Agent::config_builder()
        .proxy(None)
        .timeout_global(Some(REQUEST_TIMEOUT))
        .http_status_as_error(false)
        .user_agent("mini-control-termux")
        .build();
    Agent::with_parts(config, DefaultConnector::default(), resolver)
}

static AGENT: OnceLock<Agent> = OnceLock::new();

pub(super) fn agent() -> &'static Agent {
    AGENT.get_or_init(|| build_agent(SafeResolver))
}

fn is_blocked_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(addr) => is_blocked_v4(addr),
        IpAddr::V6(addr) => match addr.to_ipv4() {
            Some(mapped) => is_blocked_v4(mapped),
            None => {
                addr.is_unspecified()
                    || addr.is_loopback()
                    || addr.is_unicast_link_local()
                    || addr.is_multicast()
            }
        },
    }
}

fn is_blocked_v4(addr: std::net::Ipv4Addr) -> bool {
    addr.octets()[0] == 0
        || addr.is_loopback()
        || addr.is_link_local()
        || addr.is_multicast()
        || addr.is_broadcast()
}

pub(super) fn validate_url(input: &str) -> Result<Url, String> {
    let url = Url::parse(input.trim()).map_err(|_| "URL no válida".to_string())?;
    if url.scheme() != "http" && url.scheme() != "https" {
        return Err("Solo se admiten URLs http o https".to_string());
    }
    let host = url
        .host()
        .ok_or_else(|| "La URL no tiene host".to_string())?;
    let blocked = match host {
        Host::Ipv4(addr) => is_blocked_ip(IpAddr::V4(addr)),
        Host::Ipv6(addr) => is_blocked_ip(IpAddr::V6(addr)),
        Host::Domain(domain) => {
            let domain = domain.trim_end_matches('.').to_ascii_lowercase();
            domain == "localhost" || domain.ends_with(".localhost")
        }
    };
    if blocked {
        return Err("El destino no está permitido".to_string());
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
    match validate_url(url) {
        Ok(parsed) => probe_url(agent(), url, &parsed),
        Err(error) => CheckResult::offline(url.to_string(), error),
    }
}

fn probe_url(agent: &Agent, url: &str, parsed: &Url) -> CheckResult {
    let started = Instant::now();
    match agent.get(parsed.as_str()).call() {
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
        Err(error) => CheckResult::offline(url.to_string(), error.to_string()),
    }
}

pub(super) async fn check_many(urls: Vec<String>) -> Vec<CheckResult> {
    let mut handles = Vec::with_capacity(urls.len());
    for url in urls {
        let permit = PROBE_SEMAPHORE
            .acquire()
            .await
            .expect("probe semaphore is never closed");
        let original = url.clone();
        let handle = tokio::task::spawn_blocking(move || {
            let _permit = permit;
            probe(&url)
        });
        handles.push((original, handle));
    }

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
    use std::net::IpAddr;

    use super::{agent, build_agent, is_blocked_ip, probe, probe_url, validate_url};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use ureq::unversioned::resolver::DefaultResolver;
    use url::Url;

    #[test]
    fn validates_http_urls() {
        assert!(validate_url("http://192.168.1.10:8080").is_ok());
        assert!(validate_url("http://10.0.0.5:3000").is_ok());
        assert!(validate_url("http://100.100.1.2:8080").is_ok());
        assert!(validate_url("https://example.com/app").is_ok());
        assert!(validate_url("ftp://example.com").is_err());
        assert!(validate_url("javascript:alert(1)").is_err());
        assert!(validate_url("not a url").is_err());
    }

    #[test]
    fn blocks_non_lan_targets_but_allows_lan() {
        assert!(validate_url("http://127.0.0.1:8080").is_err());
        assert!(validate_url("http://localhost:8080").is_err());
        assert!(validate_url("http://foo.localhost:8080").is_err());
        assert!(validate_url("http://[::1]:8080").is_err());
        assert!(validate_url("http://0.0.0.0:8080").is_err());
        assert!(validate_url("http://169.254.169.254/latest/meta-data/").is_err());
        assert!(validate_url("http://[::ffff:127.0.0.1]:8080").is_err());
        assert!(validate_url("http://[fe80::1]:8080").is_err());

        assert!(validate_url("http://192.168.1.10:8080").is_ok());
        assert!(validate_url("http://172.16.0.10:8080").is_ok());
        assert!(validate_url("http://[fd7a:115c:a1e0::1]:8080").is_ok());
    }

    #[test]
    fn classifies_blocked_ip_addresses() {
        for blocked in [
            "127.0.0.1",
            "169.254.169.254",
            "0.0.0.0",
            "224.0.0.1",
            "255.255.255.255",
            "::1",
            "::ffff:127.0.0.1",
            "fe80::1",
            "ff02::1",
        ] {
            assert!(
                is_blocked_ip(blocked.parse::<IpAddr>().unwrap()),
                "{blocked} should be blocked"
            );
        }
        for allowed in [
            "192.168.1.10",
            "10.0.0.5",
            "172.16.0.5",
            "100.100.1.2",
            "8.8.8.8",
            "fd7a:115c:a1e0::1",
            "2001:4860:4860::8888",
        ] {
            assert!(
                !is_blocked_ip(allowed.parse::<IpAddr>().unwrap()),
                "{allowed} should be allowed"
            );
        }
    }

    #[test]
    fn agent_blocks_loopback_connections() {
        let error = agent()
            .get("http://127.0.0.1:9/")
            .call()
            .expect_err("loopback must be blocked");
        assert!(error.to_string().contains("destino no permitido"));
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

        let test_agent = build_agent(DefaultResolver::default());
        let url = format!("http://{addr}");
        let parsed = Url::parse(&url).expect("parse test url");
        let result = tokio::task::spawn_blocking(move || probe_url(&test_agent, &url, &parsed))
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
