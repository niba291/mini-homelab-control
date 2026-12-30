use std::{
    collections::{HashMap, HashSet},
    process::Stdio,
    time::Duration,
};

use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    routing::{delete, get},
};
use tokio::process::Command;
use tracing::{info, warn};

use crate::{core::error::AppError, state::AppState};

use super::dto::{CronCreateRequest, CronDeleteResponse, CronListResponse, CronTask};

fn valid_name(name: &str) -> bool {
    let chars = name.chars();
    let mut length = 0;

    for character in chars {
        length += 1;
        if !(character.is_ascii_alphanumeric() || character == '.' || character == '_' || character == '-') {
            return false;
        }
    }

    (1..=64).contains(&length)
}

fn tasks_path(state: &AppState) -> std::path::PathBuf {
    state.config().cache_dir().join("cron-tasks.json")
}

async fn save_tasks(
    state: &AppState,
    registry: &HashMap<String, CronTask>,
) -> Result<(), AppError> {
    let mut tasks: Vec<CronTask> = registry.values().cloned().collect();
    tasks.sort_by(|a, b| a.name.cmp(&b.name));
    let content = serde_json::to_string_pretty(&tasks)
        .map_err(|err| AppError::Internal(format!("failed to serialize cron tasks: {err}")))?;
    let path = tasks_path(state);
    let temp = path.with_extension("json.tmp");
    tokio::fs::write(&temp, content)
        .await
        .map_err(|err| AppError::Internal(format!("failed to persist cron tasks: {err}")))?;
    tokio::fs::rename(&temp, &path)
        .await
        .map_err(|err| AppError::Internal(format!("failed to persist cron tasks: {err}")))?;
    Ok(())
}

async fn list_cron_tasks(
    State(state): State<AppState>,
) -> Result<Json<CronListResponse>, AppError> {
    let mut tasks = {
        let registry = state.cron().lock().await;
        registry.values().cloned().collect::<Vec<CronTask>>()
    };
    tasks.sort_by(|a, b| a.name.cmp(&b.name));

    Ok(Json(CronListResponse { tasks }))
}

async fn create_cron_task(
    State(state): State<AppState>,
    Json(request): Json<CronCreateRequest>,
) -> Result<(StatusCode, Json<CronTask>), AppError> {
    let name = request.name.trim().to_string();
    if !valid_name(&name) {
        return Err(AppError::BadRequest(
            "invalid `name`: use 1-64 letters, digits, '.', '_' or '-'".to_string(),
        ));
    }

    let schedule = request.schedule.trim().to_string();
    parse_schedule(&schedule).map_err(AppError::BadRequest)?;

    let command = request.command.trim().to_string();
    if command.is_empty() {
        return Err(AppError::BadRequest(
            "`command` must not be empty".to_string(),
        ));
    }

    let task = CronTask {
        name: name.clone(),
        schedule,
        command,
    };

    let mut registry = state.cron().lock().await;
    let previous = registry.insert(name.clone(), task.clone());

    if let Err(err) = save_tasks(&state, &registry).await {
        if let Some(previous) = previous {
            registry.insert(name, previous);
        } else {
            registry.remove(&name);
        }
        return Err(err);
    }

    Ok((StatusCode::CREATED, Json(task)))
}

async fn delete_cron_task(
    State(state): State<AppState>,
    Path(name): Path<String>,
) -> Result<Json<CronDeleteResponse>, AppError> {
    let name = name.trim().to_string();
    let mut registry = state.cron().lock().await;
    let Some(removed) = registry.remove(&name) else {
        return Err(AppError::NotFound(format!("task not found: {name}")));
    };

    if let Err(err) = save_tasks(&state, &registry).await {
        registry.insert(name, removed);
        return Err(err);
    }

    Ok(Json(CronDeleteResponse { name }))
}

#[derive(Debug, Clone)]
struct CronSchedule {
    minute: Vec<bool>,
    hour: Vec<bool>,
    day_of_month: Vec<bool>,
    month: Vec<bool>,
    day_of_week: Vec<bool>,
    dom_restricted: bool,
    dow_restricted: bool,
}

fn parse_field(
    spec: &str,
    min: u32,
    max: u32,
    normalize_sunday: bool,
) -> Result<(Vec<bool>, bool), String> {
    let size = if normalize_sunday {
        7
    } else {
        (max - min + 1) as usize
    };
    let mut values = vec![false; size];
    let restricted = !spec.starts_with('*');

    for part in spec.split(',') {
        if part.is_empty() {
            return Err(format!("invalid schedule field: {spec}"));
        }
        let (base, step) = match part.split_once('/') {
            Some((base, step)) => {
                let step: u32 = step
                    .parse()
                    .map_err(|_| format!("invalid schedule step: {part}"))?;
                if step == 0 {
                    return Err(format!("invalid schedule step: {part}"));
                }
                (base, step)
            }
            None => (part, 1),
        };
        let (start, end) = if base == "*" {
            (min, max)
        } else if let Some((low, high)) = base.split_once('-') {
            let low: u32 = low
                .parse()
                .map_err(|_| format!("invalid schedule range: {part}"))?;
            let high: u32 = high
                .parse()
                .map_err(|_| format!("invalid schedule range: {part}"))?;
            (low, high)
        } else {
            let value: u32 = base
                .parse()
                .map_err(|_| format!("invalid schedule value: {part}"))?;
            if part.contains('/') { (value, max) } else { (value, value) }
        };
        if start < min || end > max || start > end {
            return Err(format!("schedule value out of range: {part}"));
        }
        let mut value = start;
        while value <= end {
            let index = if normalize_sunday {
                (value % 7) as usize
            } else {
                (value - min) as usize
            };
            values[index] = true;
            value += step;
        }
    }

    Ok((values, restricted))
}

fn parse_schedule(schedule: &str) -> Result<CronSchedule, String> {
    let fields: Vec<&str> = schedule.split_whitespace().collect();
    if fields.len() != 5 {
        return Err(format!(
            "invalid `schedule`: expected 5 fields, got {}",
            fields.len()
        ));
    }
    let (minute, _) = parse_field(fields[0], 0, 59, false)?;
    let (hour, _) = parse_field(fields[1], 0, 23, false)?;
    let (day_of_month, dom_restricted) = parse_field(fields[2], 1, 31, false)?;
    let (month, _) = parse_field(fields[3], 1, 12, false)?;
    let (day_of_week, dow_restricted) = parse_field(fields[4], 0, 7, true)?;
    Ok(CronSchedule {
        minute,
        hour,
        day_of_month,
        month,
        day_of_week,
        dom_restricted,
        dow_restricted,
    })
}

#[derive(Clone, Copy)]
struct LocalTime {
    minute: u32,
    hour: u32,
    day: u32,
    month: u32,
    dow: u32,
    year: i32,
    yday: i32,
}

fn local_now() -> LocalTime {
    let mut now: libc::time_t = 0;
    let mut tm: libc::tm = unsafe { std::mem::zeroed() };
    unsafe {
        libc::time(&mut now);
        libc::localtime_r(&now, &mut tm);
    }
    LocalTime {
        minute: tm.tm_min as u32,
        hour: tm.tm_hour as u32,
        day: tm.tm_mday as u32,
        month: (tm.tm_mon + 1) as u32,
        dow: tm.tm_wday as u32,
        year: tm.tm_year + 1900,
        yday: tm.tm_yday,
    }
}

impl CronSchedule {
    fn matches(&self, time: &LocalTime) -> bool {
        if !self.minute.get(time.minute as usize).copied().unwrap_or(false) {
            return false;
        }
        if !self.hour.get(time.hour as usize).copied().unwrap_or(false) {
            return false;
        }
        if !self
            .month
            .get((time.month - 1) as usize)
            .copied()
            .unwrap_or(false)
        {
            return false;
        }
        let dom_match = self
            .day_of_month
            .get((time.day - 1) as usize)
            .copied()
            .unwrap_or(false);
        let dow_match = self
            .day_of_week
            .get(time.dow as usize)
            .copied()
            .unwrap_or(false);
        if self.dom_restricted && self.dow_restricted {
            dom_match || dow_match
        } else {
            dom_match && dow_match
        }
    }
}

type TaskKey = (String, String, String);

fn task_key(task: &CronTask) -> TaskKey {
    (
        task.name.clone(),
        task.schedule.clone(),
        task.command.clone(),
    )
}

pub fn spawn_scheduler(state: AppState) {
    drop(tokio::spawn(async move {
        let mut last_run: HashMap<TaskKey, String> = HashMap::new();
        loop {
            run_due(&state, &mut last_run).await;
            tokio::time::sleep(Duration::from_secs(20)).await;
        }
    }));
}

async fn run_due(state: &AppState, last_run: &mut HashMap<TaskKey, String>) {
    let now = local_now();
    let key = format!("{}-{}-{:02}:{:02}", now.year, now.yday, now.hour, now.minute);
    let tasks: Vec<CronTask> = state.cron().lock().await.values().cloned().collect();
    let identities: HashSet<TaskKey> = tasks.iter().map(task_key).collect();
    last_run.retain(|identity, _| identities.contains(identity));

    for task in tasks {
        let identity = task_key(&task);
        if last_run.get(&identity) == Some(&key) {
            continue;
        }
        let Ok(schedule) = parse_schedule(&task.schedule) else {
            continue;
        };
        if !schedule.matches(&now) {
            continue;
        }
        last_run.insert(identity, key.clone());
        let root = state.root().to_path_buf();
        let name = task.name.clone();
        let command = task.command.clone();
        tokio::spawn(async move {
            info!(task = %name, "cron task started");
            let result = Command::new("sh")
                .arg("-c")
                .arg(&command)
                .current_dir(&root)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .await;
            match result {
                Ok(status) => {
                    info!(task = %name, code = ?status.code(), "cron task finished")
                }
                Err(err) => warn!(task = %name, error = %err, "cron task failed to start"),
            }
        });
    }
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_cron_tasks).post(create_cron_task))
        .route("/{name}", delete(delete_cron_task))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn time(minute: u32, hour: u32, day: u32, month: u32, dow: u32) -> LocalTime {
        LocalTime {
            minute,
            hour,
            day,
            month,
            dow,
            year: 2026,
            yday: 0,
        }
    }

    #[test]
    fn wildcard_matches_any_time() {
        let schedule = parse_schedule("* * * * *").unwrap();
        assert!(schedule.matches(&time(37, 13, 5, 6, 3)));
    }

    #[test]
    fn step_and_range_match() {
        let schedule = parse_schedule("*/15 9-17 * * 1-5").unwrap();
        assert!(schedule.matches(&time(15, 9, 10, 6, 1)));
        assert!(schedule.matches(&time(45, 17, 10, 6, 5)));
        assert!(!schedule.matches(&time(16, 9, 10, 6, 1)));
        assert!(!schedule.matches(&time(15, 9, 10, 6, 6)));
        assert!(!schedule.matches(&time(15, 18, 10, 6, 1)));
    }

    #[test]
    fn sunday_is_zero_and_seven() {
        assert!(parse_schedule("0 0 * * 7").unwrap().matches(&time(0, 0, 1, 1, 0)));
        assert!(parse_schedule("0 0 * * 0").unwrap().matches(&time(0, 0, 1, 1, 0)));
        assert!(!parse_schedule("0 0 * * 7").unwrap().matches(&time(0, 0, 1, 1, 1)));
    }

    #[test]
    fn dom_and_dow_both_restricted_use_or() {
        let schedule = parse_schedule("0 0 15 * 1").unwrap();
        assert!(schedule.matches(&time(0, 0, 15, 6, 3)));
        assert!(schedule.matches(&time(0, 0, 10, 6, 1)));
        assert!(!schedule.matches(&time(0, 0, 10, 6, 3)));
    }

    #[test]
    fn recreated_task_with_new_command_has_new_key() {
        let task = CronTask {
            name: "backup".to_string(),
            schedule: "0 * * * *".to_string(),
            command: "echo old".to_string(),
        };
        let mut recreated = task.clone();
        recreated.command = "echo new".to_string();

        assert_ne!(task_key(&task), task_key(&recreated));
    }

    #[test]
    fn step_day_field_still_requires_other_day_field() {
        let schedule = parse_schedule("0 0 */2 * 1").unwrap();
        assert!(schedule.matches(&time(0, 0, 5, 6, 1)));
        assert!(!schedule.matches(&time(0, 0, 6, 6, 1)));
        assert!(!schedule.matches(&time(0, 0, 5, 6, 2)));
    }

    #[test]
    fn invalid_schedules_are_rejected() {
        for invalid in ["61 * * * *", "* * * *", "*/0 * * * *", "a * * * *", "* * 32 * *"] {
            assert!(parse_schedule(invalid).is_err(), "{invalid}");
        }
    }
}
