use std::{
    collections::HashMap,
    sync::{Mutex, OnceLock},
};

use tokio::sync::Semaphore;
use ureq::{http::header, ResponseExt};
use url::Url;

use crate::core::error::AppError;

use super::probe::{agent, validate_url};

const HTML_LIMIT: u64 = 256 * 1024;
const ICON_LIMIT: u64 = 512 * 1024;
const CACHE_LIMIT: usize = 128;
const ICON_CONCURRENCY: usize = 4;

static ICON_SEMAPHORE: Semaphore = Semaphore::const_new(ICON_CONCURRENCY);

#[derive(Clone)]
pub(super) struct CachedIcon {
    pub(super) bytes: Vec<u8>,
    pub(super) content_type: String,
}

static ICON_CACHE: OnceLock<Mutex<HashMap<String, CachedIcon>>> = OnceLock::new();

fn cache() -> &'static Mutex<HashMap<String, CachedIcon>> {
    ICON_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

pub(super) async fn fetch_cached(app_url: &str) -> Result<CachedIcon, AppError> {
    let base = validate_url(app_url).map_err(AppError::BadRequest)?;
    let key = base.to_string();

    if let Ok(guard) = cache().lock()
        && let Some(cached) = guard.get(&key)
    {
        return Ok(cached.clone());
    }

    let permit = ICON_SEMAPHORE
        .acquire()
        .await
        .map_err(|_| AppError::Unavailable("No se pudo obtener el icono".to_string()))?;
    let fetch_base = base.clone();
    let icon = tokio::task::spawn_blocking(move || {
        let _permit = permit;
        fetch_icon(&fetch_base)
    })
    .await
    .map_err(|_| AppError::Unavailable("No se pudo obtener el icono".to_string()))?
    .ok_or_else(|| AppError::NotFound("No se encontró icono para la aplicación".to_string()))?;

    if let Ok(mut guard) = cache().lock() {
        if guard.len() >= CACHE_LIMIT {
            guard.clear();
        }
        guard.insert(key, icon.clone());
    }

    Ok(icon)
}

fn fetch_icon(base: &Url) -> Option<CachedIcon> {
    let agent = agent();
    let mut candidates = Vec::new();

    if let Some(icon_url) = discover_icon_url(agent, base) {
        candidates.push(icon_url);
    }
    if let Ok(fallback) = base.join("/favicon.ico")
        && !candidates.contains(&fallback)
    {
        candidates.push(fallback);
    }

    candidates
        .iter()
        .find_map(|candidate| download_icon(agent, candidate))
}

fn discover_icon_url(agent: &ureq::Agent, base: &Url) -> Option<Url> {
    let mut response = agent.get(base.as_str()).call().ok()?;
    if !response.status().is_success() {
        return None;
    }

    let final_url = Url::parse(&response.get_uri().to_string()).unwrap_or_else(|_| base.clone());
    let bytes = response
        .body_mut()
        .with_config()
        .limit(HTML_LIMIT)
        .read_to_vec()
        .ok()?;
    let html = String::from_utf8_lossy(&bytes);
    let href = extract_icon_href(&html)?;
    let href = href.trim();
    if href.is_empty() || href.starts_with("data:") {
        return None;
    }

    let icon_url = final_url.join(href).ok()?;
    if validate_url(icon_url.as_str()).is_ok() {
        Some(icon_url)
    } else {
        None
    }
}

fn download_icon(agent: &ureq::Agent, url: &Url) -> Option<CachedIcon> {
    let mut response = agent.get(url.as_str()).call().ok()?;
    if !response.status().is_success() {
        return None;
    }

    let header_type = response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .map(|value| {
            value
                .split(';')
                .next()
                .unwrap_or("")
                .trim()
                .to_ascii_lowercase()
        });
    let bytes = response
        .body_mut()
        .with_config()
        .limit(ICON_LIMIT)
        .read_to_vec()
        .ok()?;
    if bytes.is_empty() {
        return None;
    }

    let content_type = match (header_type, sniff_image(&bytes)) {
        (_, Some(sniffed)) => sniffed.to_string(),
        (Some(header_type), None) if header_type.starts_with("image/") => header_type,
        _ => return None,
    };

    Some(CachedIcon {
        bytes,
        content_type,
    })
}

fn sniff_image(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0, 0, 1, 0]) {
        Some("image/x-icon")
    } else if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(b"GIF8") {
        Some("image/gif")
    } else if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        Some("image/jpeg")
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        let prefix = String::from_utf8_lossy(&bytes[..bytes.len().min(512)]).to_ascii_lowercase();
        if prefix.contains("<svg") {
            Some("image/svg+xml")
        } else {
            None
        }
    }
}

fn extract_icon_href(html: &str) -> Option<String> {
    let lower = html.to_ascii_lowercase();
    let mut from = 0;

    while let Some(relative) = lower[from..].find("<link") {
        let start = from + relative;
        let end = lower[start..]
            .find('>')
            .map(|offset| start + offset)
            .unwrap_or(html.len());
        let tag = &html[start..end];
        let rel = extract_attr(tag, "rel");
        let is_icon = rel.is_some_and(|value| {
            value
                .to_ascii_lowercase()
                .split_whitespace()
                .any(|part| part == "icon" || part.ends_with("-icon"))
        });
        if is_icon
            && let Some(href) = extract_attr(tag, "href")
            && !href.trim().is_empty()
        {
            return Some(href);
        }
        from = end.saturating_add(1);
        if from >= lower.len() {
            break;
        }
    }

    None
}

fn extract_attr(tag: &str, name: &str) -> Option<String> {
    let lower = tag.to_ascii_lowercase();
    let mut from = 0;

    while let Some(relative) = lower[from..].find(name) {
        let index = from + relative;
        let boundary_before = index == 0
            || lower[..index]
                .chars()
                .next_back()
                .is_some_and(char::is_whitespace);
        if boundary_before {
            let rest = tag[index + name.len()..].trim_start();
            if let Some(after_eq) = rest.strip_prefix('=') {
                let value = after_eq.trim_start();
                if let Some(quote) = value.chars().next().filter(|c| *c == '"' || *c == '\'') {
                    if let Some(end) = value[1..].find(quote) {
                        return Some(value[1..1 + end].to_string());
                    }
                } else {
                    let end = value
                        .find(|c: char| c.is_whitespace() || c == '>')
                        .unwrap_or(value.len());
                    if end > 0 {
                        return Some(value[..end].to_string());
                    }
                }
            }
        }
        from = index + name.len();
        if from >= lower.len() {
            break;
        }
    }

    None
}

#[cfg(test)]
mod tests {
    use super::{extract_icon_href, fetch_cached, sniff_image};
    use crate::core::error::AppError;

    #[test]
    fn extracts_icon_link_from_html() {
        let html = r#"<html><head><link href="/assets/logo.png" rel="shortcut icon"></head></html>"#;
        assert_eq!(
            extract_icon_href(html).as_deref(),
            Some("/assets/logo.png")
        );
        let html = r#"<link rel='apple-touch-icon' href='icon.png'>"#;
        assert_eq!(extract_icon_href(html).as_deref(), Some("icon.png"));
    }

    #[test]
    fn ignores_non_icon_links() {
        let html = r#"<link rel="stylesheet" href="/style.css"><link rel="preload" href="/font.woff">"#;
        assert!(extract_icon_href(html).is_none());
    }

    #[tokio::test]
    async fn rejects_blocked_icon_urls() {
        let result = fetch_cached("http://127.0.0.1:8080/favicon.ico").await;
        assert!(matches!(result, Err(AppError::BadRequest(_))));
        let result = fetch_cached("http://169.254.169.254/latest/meta-data/").await;
        assert!(matches!(result, Err(AppError::BadRequest(_))));
    }

    #[test]
    fn sniffs_common_image_formats() {
        assert_eq!(sniff_image(&[0, 0, 1, 0, 1]), Some("image/x-icon"));
        assert_eq!(sniff_image(b"\x89PNG\r\n\x1a\nrest"), Some("image/png"));
        assert_eq!(sniff_image(b"<svg viewBox=\"0 0 24 24\"></svg>"), Some("image/svg+xml"));
        assert!(sniff_image(b"<html></html>").is_none());
    }
}
