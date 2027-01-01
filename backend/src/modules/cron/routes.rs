use std::{
    collections::{HashMap, HashSet},
    path::Path,
    process::{ExitStatus, Stdio},
    sync::{Arc, Mutex as StdMutex},
    time::Duration,
};

use axum::{
    Json, Router,
    extract::{Path as AxumPath, State},
    http::StatusCode,
    routing::{delete, get},
};
use tokio::process::Command;
use tracing::{info, warn};

use crate::{core::error::AppError, state::AppState};

use super::dto::{CronCreateRequest, CronDeleteResponse, CronListResponse, CronTask};

const TASK_TIMEOUT: Duration = Duration::from_secs(300);
const LOG_DIR: &str = "cron-logs";
const LAST_RUN_FILE: &str = "cron-last-run.json";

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

    let _persist = state.cron_persist().lock().await;
    let next = {
        let registry = state.cron().lock().await;
        if registry.contains_key(&name) {
            return Err(AppError::Conflict(format!("task already exists: {name}")));
        }
        let mut next = registry.clone();
        next.insert(name.clone(), task.clone());
        next
    };
    save_tasks(&state, &next).await?;
    state.cron().lock().await.insert(name, task.clone());

    Ok((StatusCode::CREATED, Json(task)))
}

async fn delete_cron_task(
    State(state): State<AppState>,
    AxumPath(name): AxumPath<String>,
) -> Result<Json<CronDeleteResponse>, AppError> {
    let name = name.trim().to_string();
    let _persist = state.cron_persist().lock().await;
    let next = {
        let registry = state.cron().lock().await;
        if !registry.contains_key(&name) {
            return Err(AppError::NotFound(format!("task not found: {name}")));
        }
        let mut next = registry.clone();
        next.remove(&name);
        next
    };
    save_tasks(&state, &next).await?;
    state.cron().lock().await.remove(&name);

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

fn last_run_path(state: &AppState) -> std::path::PathBuf {
    state.config().cache_dir().join(LAST_RUN_FILE)
}

fn load_last_run(path: &Path) -> HashMap<TaskKey, String> {
    let Ok(content) = std::fs::read_to_string(path) else {
        return HashMap::new();
    };
    serde_json::from_str::<Vec<(TaskKey, String)>>(&content)
        .unwrap_or_default()
        .into_iter()
        .collect()
}

async fn save_last_run(path: &Path, last_run: &HashMap<TaskKey, String>) -> std::io::Result<()> {
    let mut entries: Vec<(&TaskKey, &String)> = last_run.iter().collect();
    entries.sort_by(|a, b| a.0.cmp(b.0));
    let content = serde_json::to_vec(&entries).map_err(std::io::Error::other)?;
    let temp = path.with_extension("json.tmp");
    tokio::fs::write(&temp, content).await?;
    tokio::fs::rename(&temp, path).await?;
    Ok(())
}

#[derive(Clone, Default)]
struct RunningTasks(Arc<StdMutex<HashSet<String>>>);

struct RunningGuard {
    tasks: RunningTasks,
    name: String,
}

impl RunningTasks {
    fn try_start(&self, name: &str) -> Option<RunningGuard> {
        let mut running = self.0.lock().unwrap_or_else(|err| err.into_inner());
        if !running.insert(name.to_string()) {
            return None;
        }
        Some(RunningGuard {
            tasks: self.clone(),
            name: name.to_string(),
        })
    }
}

impl Drop for RunningGuard {
    fn drop(&mut self) {
        let mut running = self.tasks.0.lock().unwrap_or_else(|err| err.into_inner());
        running.remove(&self.name);
    }
}

enum RunOutcome {
    Exited(ExitStatus),
    TimedOut,
}

fn open_log(path: &Path) -> std::io::Result<(Stdio, Stdio)> {
    let file = std::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(true)
        .open(path)?;
    let stderr = file.try_clone()?;
    Ok((Stdio::from(file), Stdio::from(stderr)))
}

async fn run_command(
    root: &Path,
    command: &str,
    log_path: &Path,
    timeout: Duration,
) -> std::io::Result<RunOutcome> {
    let (stdout, stderr) = open_log(log_path).unwrap_or_else(|err| {
        warn!(path = %log_path.display(), error = %err, "failed to open cron log");
        (Stdio::null(), Stdio::null())
    });
    let mut child = Command::new("sh")
        .arg("-c")
        .arg(command)
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(stdout)
        .stderr(stderr)
        .process_group(0)
        .kill_on_drop(true)
        .spawn()?;
    let pid = child.id();

    match tokio::time::timeout(timeout, child.wait()).await {
        Ok(result) => result.map(RunOutcome::Exited),
        Err(_) => {
            if let Some(pid) = pid {
                unsafe {
                    libc::kill(-(pid as i32), libc::SIGKILL);
                }
            }
            let _ = child.wait().await;
            Ok(RunOutcome::TimedOut)
        }
    }
}

pub fn spawn_scheduler(state: AppState) {
    let logs_dir = state.config().cache_dir().join(LOG_DIR);
    if let Err(err) = std::fs::create_dir_all(&logs_dir) {
        warn!(path = %logs_dir.display(), error = %err, "failed to create cron log directory");
    }
    let state_path = last_run_path(&state);
    let mut last_run = load_last_run(&state_path);
    drop(tokio::spawn(async move {
        let running = RunningTasks::default();
        loop {
            run_due(&state, &mut last_run, &state_path, &running).await;
            tokio::time::sleep(Duration::from_secs(20)).await;
        }
    }));
}

async fn run_due(
    state: &AppState,
    last_run: &mut HashMap<TaskKey, String>,
    state_path: &Path,
    running: &RunningTasks,
) {
    let now = local_now();
    let key = format!("{}-{}-{:02}:{:02}", now.year, now.yday, now.hour, now.minute);
    let tasks: Vec<CronTask> = state.cron().lock().await.values().cloned().collect();
    let identities: HashSet<TaskKey> = tasks.iter().map(task_key).collect();
    last_run.retain(|identity, _| identities.contains(identity));
    let logs_dir = state.config().cache_dir().join(LOG_DIR);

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
        if let Err(err) = save_last_run(state_path, last_run).await {
            warn!(
                path = %state_path.display(),
                error = %err,
                "failed to persist cron last-run state"
            );
        }
        let Some(guard) = running.try_start(&task.name) else {
            warn!(task = %task.name, "cron task skipped: previous run is still active");
            continue;
        };
        let root = state.root().to_path_buf();
        let name = task.name.clone();
        let command = task.command.clone();
        let log_path = logs_dir.join(format!("{name}.log"));
        tokio::spawn(async move {
            let _guard = guard;
            info!(task = %name, log = %log_path.display(), "cron task started");
            match run_command(&root, &command, &log_path, TASK_TIMEOUT).await {
                Ok(RunOutcome::Exited(status)) if status.success() => {
                    info!(task = %name, log = %log_path.display(), "cron task finished")
                }
                Ok(RunOutcome::Exited(status)) => warn!(
                    task = %name,
                    code = ?status.code(),
                    log = %log_path.display(),
                    "cron task failed"
                ),
                Ok(RunOutcome::TimedOut) => warn!(
                    task = %name,
                    log = %log_path.display(),
                    "cron task timed out"
                ),
                Err(err) => warn!(
                    task = %name,
                    error = %err,
                    log = %log_path.display(),
                    "cron task failed to start"
                ),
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
    use std::{
        path::PathBuf,
        sync::atomic::{AtomicU64, Ordering},
        time::Instant,
    };

    use crate::config::Config;

    use super::*;

    static NEXT_DIR: AtomicU64 = AtomicU64::new(0);

    struct TempDir(PathBuf);

    impl TempDir {
        fn new(label: &str) -> Self {
            let path = std::env::temp_dir().join(format!(
                "pocket-cron-test-{label}-{}-{}",
                std::process::id(),
                NEXT_DIR.fetch_add(1, Ordering::Relaxed)
            ));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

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

    fn test_state(dir: &TempDir) -> AppState {
        let cache = dir.path().join("cache");
        std::fs::create_dir_all(&cache).unwrap();
        AppState::new(Config {
            addr: "127.0.0.1:0".parse().unwrap(),
            root: dir.path().to_path_buf(),
            root_prefix: PathBuf::from("/"),
            cache_dir: cache,
            thumb_width: 320,
            thumb_cache_limit_bytes: 64 * 1024 * 1024,
            thumb_concurrency: 1,
            thumb_timeout: Duration::from_secs(5),
            thumb_failure_ttl: Duration::from_secs(3600),
            thumb_retry_ttl: Duration::from_secs(60),
            thumb_tmp_ttl: Duration::from_secs(300),
            thumb_prune_interval: Duration::from_secs(600),
            terminal_max_sessions: 4,
        })
    }

    #[tokio::test]
    async fn rejects_duplicate_task_name() {
        let dir = TempDir::new("duplicate");
        let state = test_state(&dir);

        let first = create_cron_task(
            State(state.clone()),
            Json(CronCreateRequest {
                name: "backup".to_string(),
                schedule: "* * * * *".to_string(),
                command: "echo first".to_string(),
            }),
        )
        .await;
        assert!(matches!(first, Ok((StatusCode::CREATED, _))));

        let second = create_cron_task(
            State(state.clone()),
            Json(CronCreateRequest {
                name: "backup".to_string(),
                schedule: "* * * * *".to_string(),
                command: "echo second".to_string(),
            }),
        )
        .await;
        assert!(matches!(second, Err(AppError::Conflict(_))));

        let tasks = state.cron().lock().await;
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks.get("backup").unwrap().command, "echo first");
    }

    #[tokio::test]
    async fn concurrent_creates_are_all_persisted() {
        let dir = TempDir::new("concurrent");
        let state = test_state(&dir);
        let mut handles = Vec::new();

        for index in 0..8 {
            let state = state.clone();
            handles.push(tokio::spawn(async move {
                create_cron_task(
                    State(state),
                    Json(CronCreateRequest {
                        name: format!("task-{index}"),
                        schedule: "* * * * *".to_string(),
                        command: "echo hi".to_string(),
                    }),
                )
                .await
            }));
        }

        for handle in handles {
            assert!(matches!(
                handle.await.unwrap(),
                Ok((StatusCode::CREATED, _))
            ));
        }

        let tasks = state.cron().lock().await;
        assert_eq!(tasks.len(), 8);
        drop(tasks);
        let content = std::fs::read_to_string(tasks_path(&state)).expect("read tasks file");
        let persisted: Vec<CronTask> = serde_json::from_str(&content).expect("parse tasks file");
        assert_eq!(persisted.len(), 8);
    }

    #[test]
    fn prevents_overlapping_runs() {
        let running = RunningTasks::default();
        let guard = running.try_start("backup").expect("first run starts");
        assert!(running.try_start("backup").is_none());
        let other = running.try_start("other").expect("other task starts");
        drop(other);
        drop(guard);
        assert!(running.try_start("backup").is_some());
    }

    #[tokio::test]
    async fn last_run_survives_restart() {
        let dir = TempDir::new("state");
        let path = dir.path().join("cron-last-run.json");
        let task = CronTask {
            name: "backup".to_string(),
            schedule: "* * * * *".to_string(),
            command: "echo hi".to_string(),
        };
        let identity = task_key(&task);
        let mut before = HashMap::new();
        before.insert(identity.clone(), "2026-366-23:59".to_string());

        save_last_run(&path, &before).await.expect("save state");
        let after = load_last_run(&path);

        assert_eq!(after.get(&identity).map(String::as_str), Some("2026-366-23:59"));
    }

    #[tokio::test]
    async fn command_logs_output_and_exit_code() {
        let dir = TempDir::new("output");
        let log = dir.path().join("task.log");
        let outcome = run_command(
            dir.path(),
            "echo out; echo err >&2; exit 3",
            &log,
            Duration::from_secs(5),
        )
        .await
        .expect("run command");

        let code = match outcome {
            RunOutcome::Exited(status) => status.code(),
            RunOutcome::TimedOut => panic!("unexpected timeout"),
        };
        assert_eq!(code, Some(3));
        let content = std::fs::read_to_string(&log).expect("read log");
        assert!(content.contains("out"));
        assert!(content.contains("err"));
    }

    #[tokio::test]
    async fn command_times_out_and_kills_process_group() {
        let dir = TempDir::new("timeout");
        let log = dir.path().join("task.log");
        let pid_path = dir.path().join("child.pid");
        let command = format!("sleep 30 & echo $! > '{}'; wait", pid_path.display());
        let started = Instant::now();

        let outcome = run_command(
            dir.path(),
            &command,
            &log,
            Duration::from_millis(500),
        )
        .await
        .expect("run command");

        assert!(matches!(outcome, RunOutcome::TimedOut));
        assert!(started.elapsed() < Duration::from_secs(3));
        let pid: u32 = std::fs::read_to_string(&pid_path)
            .expect("read child pid")
            .trim()
            .parse()
            .expect("parse child pid");
        let proc_path = PathBuf::from(format!("/proc/{pid}"));
        let mut gone = false;
        for _ in 0..50 {
            if !proc_path.exists() {
                gone = true;
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        assert!(gone, "child process {pid} survived timeout");
    }
}
