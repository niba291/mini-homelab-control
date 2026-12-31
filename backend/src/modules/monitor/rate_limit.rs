use std::{
    collections::HashMap,
    net::IpAddr,
    sync::{Mutex, OnceLock},
    time::{Duration, Instant},
};

const WINDOW: Duration = Duration::from_secs(60);
const CHECK_LIMIT: u32 = 30;
const ICON_LIMIT: u32 = 240;

#[derive(Clone, Copy)]
enum Kind {
    Check,
    Icon,
}

#[derive(Default)]
struct Window {
    started: Option<Instant>,
    checks: u32,
    icons: u32,
}

static LIMITS: OnceLock<Mutex<HashMap<IpAddr, Window>>> = OnceLock::new();

fn limits() -> &'static Mutex<HashMap<IpAddr, Window>> {
    LIMITS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn normalize(ip: IpAddr) -> IpAddr {
    match ip {
        IpAddr::V6(address) => address
            .to_ipv4_mapped()
            .map(IpAddr::V4)
            .unwrap_or(IpAddr::V6(address)),
        IpAddr::V4(_) => ip,
    }
}

fn allow(ip: IpAddr, kind: Kind) -> bool {
    let now = Instant::now();
    let mut guard = limits().lock().unwrap_or_else(|err| err.into_inner());
    guard.retain(|_, window| {
        window
            .started
            .is_some_and(|started| now.saturating_duration_since(started) < WINDOW)
    });
    let window = guard.entry(normalize(ip)).or_default();
    if window.started.is_none() {
        window.started = Some(now);
    }
    let (counter, limit) = match kind {
        Kind::Check => (&mut window.checks, CHECK_LIMIT),
        Kind::Icon => (&mut window.icons, ICON_LIMIT),
    };
    if *counter >= limit {
        return false;
    }
    *counter += 1;
    true
}

pub(super) fn allow_check(ip: IpAddr) -> bool {
    allow(ip, Kind::Check)
}

pub(super) fn allow_icon(ip: IpAddr) -> bool {
    allow(ip, Kind::Icon)
}

#[cfg(test)]
mod tests {
    use std::net::{IpAddr, Ipv4Addr};

    use super::{CHECK_LIMIT, allow_check, normalize};

    #[test]
    fn limits_checks_per_client() {
        let ip = IpAddr::V4(Ipv4Addr::new(192, 0, 2, 10));
        for _ in 0..CHECK_LIMIT {
            assert!(allow_check(ip));
        }
        assert!(!allow_check(ip));
        assert!(allow_check(IpAddr::V4(Ipv4Addr::new(192, 0, 2, 11))));
    }

    #[test]
    fn normalizes_ipv4_mapped_addresses() {
        let mapped: IpAddr = "::ffff:192.0.2.10".parse().unwrap();
        assert_eq!(normalize(mapped), IpAddr::V4(Ipv4Addr::new(192, 0, 2, 10)));
    }
}
