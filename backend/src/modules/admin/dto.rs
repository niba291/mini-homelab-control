use serde::Serialize;

#[derive(Serialize)]
pub(super) struct Pm2Process {
    pub(super) id: u32,
    pub(super) name: String,
    pub(super) pid: u32,
    pub(super) status: String,
    pub(super) cpu_percent: f64,
    pub(super) memory_bytes: u64,
    pub(super) restarts: u32,
}

#[derive(Serialize)]
pub(super) struct Pm2ProcessesResponse {
    pub(super) processes: Vec<Pm2Process>,
}

#[derive(Serialize)]
pub(super) struct DockerContainer {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) image: String,
    pub(super) state: String,
    pub(super) status: String,
    pub(super) ports: String,
}

#[derive(Serialize)]
pub(super) struct DockerContainersResponse {
    pub(super) containers: Vec<DockerContainer>,
}

#[derive(Serialize)]
pub(super) struct AdminActionResponse {
    pub(super) id: String,
    pub(super) action: String,
}
