use serde::Deserialize;

use crate::core::error::AppError;

use super::{command, dto::Pm2Process};

#[derive(Deserialize, Default)]
struct RawPm2Process {
    #[serde(default)]
    pm_id: u32,
    #[serde(default)]
    name: String,
    #[serde(default)]
    pid: u32,
    #[serde(default)]
    pm2_env: RawPm2Env,
    #[serde(default)]
    monit: RawPm2Monit,
}

#[derive(Deserialize, Default)]
struct RawPm2Env {
    #[serde(default)]
    status: String,
    #[serde(default)]
    restart_time: u32,
}

#[derive(Deserialize, Default)]
struct RawPm2Monit {
    #[serde(default)]
    cpu: f64,
    #[serde(default)]
    memory: u64,
}

pub(super) async fn list() -> Result<Vec<Pm2Process>, AppError> {
    let output = command::run("pm2", &["jlist"]).await?;
    parse_list(&output)
}

fn parse_list(output: &str) -> Result<Vec<Pm2Process>, AppError> {
    let raw: Vec<RawPm2Process> = serde_json::from_str(output)
        .map_err(|err| AppError::Unavailable(format!("invalid pm2 output: {err}")))?;

    let mut processes: Vec<Pm2Process> = raw
        .into_iter()
        .map(|process| Pm2Process {
            id: process.pm_id,
            name: process.name,
            pid: process.pid,
            status: process.pm2_env.status,
            cpu_percent: process.monit.cpu,
            memory_bytes: process.monit.memory,
            restarts: process.pm2_env.restart_time,
        })
        .collect();
    processes.sort_by_key(|process| process.id);
    Ok(processes)
}

pub(super) async fn action(id: u32, action: &str) -> Result<(), AppError> {
    if !matches!(action, "start" | "stop" | "restart") {
        return Err(AppError::BadRequest(format!(
            "unsupported pm2 action: {action}"
        )));
    }

    let id = id.to_string();
    command::run("pm2", &[action, &id]).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::parse_list;

    #[test]
    fn parses_pm2_processes() {
        let output = r#"[
            {
                "name": "api",
                "pm_id": 2,
                "pid": 4321,
                "monit": { "cpu": 1.5, "memory": 1048576 },
                "pm2_env": { "status": "online", "restart_time": 3 }
            },
            {
                "name": "worker",
                "pm_id": 0,
                "pid": 0,
                "monit": {},
                "pm2_env": { "status": "stopped", "restart_time": 0 }
            }
        ]"#;

        let processes = parse_list(output).expect("valid pm2 output");

        assert_eq!(processes.len(), 2);
        assert_eq!(processes[0].id, 0);
        assert_eq!(processes[0].name, "worker");
        assert_eq!(processes[0].status, "stopped");
        assert_eq!(processes[1].id, 2);
        assert_eq!(processes[1].name, "api");
        assert_eq!(processes[1].pid, 4321);
        assert_eq!(processes[1].cpu_percent, 1.5);
        assert_eq!(processes[1].memory_bytes, 1048576);
        assert_eq!(processes[1].restarts, 3);
    }

    #[test]
    fn rejects_invalid_pm2_output() {
        assert!(parse_list("not json").is_err());
    }
}
