use axum::{Json, Router, extract::Path, routing::{get, post}};

use crate::{core::error::AppError, state::AppState};

use super::{
    docker,
    dto::{
        AdminActionResponse, DockerContainersResponse, Pm2ProcessesResponse,
    },
    pm2,
};

async fn list_pm2() -> Result<Json<Pm2ProcessesResponse>, AppError> {
    let processes = pm2::list().await?;
    Ok(Json(Pm2ProcessesResponse { processes }))
}

async fn pm2_action(
    Path((id, action)): Path<(u32, String)>,
) -> Result<Json<AdminActionResponse>, AppError> {
    pm2::action(id, &action).await?;
    Ok(Json(AdminActionResponse {
        id: id.to_string(),
        action,
    }))
}

async fn list_docker() -> Result<Json<DockerContainersResponse>, AppError> {
    let containers = docker::list().await?;
    Ok(Json(DockerContainersResponse { containers }))
}

async fn docker_action(
    Path((id, action)): Path<(String, String)>,
) -> Result<Json<AdminActionResponse>, AppError> {
    docker::action(&id, &action).await?;
    Ok(Json(AdminActionResponse { id, action }))
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/pm2", get(list_pm2))
        .route("/pm2/{id}/{action}", post(pm2_action))
        .route("/docker", get(list_docker))
        .route("/docker/{id}/{action}", post(docker_action))
}
