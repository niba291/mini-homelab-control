use serde::Deserialize;

use crate::core::error::AppError;

use super::{command, dto::DockerContainer};

#[derive(Deserialize, Default)]
struct RawDockerContainer {
    #[serde(rename = "ID", default)]
    id: String,
    #[serde(rename = "Names", default)]
    names: String,
    #[serde(rename = "Image", default)]
    image: String,
    #[serde(rename = "State", default)]
    state: String,
    #[serde(rename = "Status", default)]
    status: String,
    #[serde(rename = "Ports", default)]
    ports: String,
}

pub(super) async fn list() -> Result<Vec<DockerContainer>, AppError> {
    let output = command::run(
        "docker",
        &["ps", "-a", "--no-trunc", "--format", "{{json .}}"],
    )
    .await?;
    parse_list(&output)
}

fn parse_list(output: &str) -> Result<Vec<DockerContainer>, AppError> {
    let mut containers = Vec::new();

    for line in output.lines().map(str::trim).filter(|line| !line.is_empty()) {
        let raw: RawDockerContainer = serde_json::from_str(line)
            .map_err(|err| AppError::Unavailable(format!("invalid docker output: {err}")))?;
        let name = raw
            .names
            .split(',')
            .next()
            .unwrap_or_default()
            .trim_start_matches('/')
            .to_string();

        containers.push(DockerContainer {
            id: raw.id,
            name,
            image: raw.image,
            state: raw.state,
            status: raw.status,
            ports: raw.ports,
        });
    }

    containers.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(containers)
}

fn valid_container_id(id: &str) -> bool {
    let mut chars = id.chars();
    let Some(first) = chars.next() else {
        return false;
    };

    id.len() <= 128
        && first.is_ascii_alphanumeric()
        && chars.all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, '_' | '.' | '-')
        })
}

pub(super) async fn action(id: &str, action: &str) -> Result<(), AppError> {
    if !valid_container_id(id) {
        return Err(AppError::BadRequest(format!(
            "invalid container id: {id}"
        )));
    }
    if !matches!(action, "start" | "stop" | "restart") {
        return Err(AppError::BadRequest(format!(
            "unsupported docker action: {action}"
        )));
    }

    command::run("docker", &[action, id]).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{parse_list, valid_container_id};

    #[test]
    fn parses_docker_containers() {
        let output = concat!(
            r#"{"ID":"abc123","Names":"/web","Image":"nginx:latest","State":"running","Status":"Up 2 hours","Ports":"0.0.0.0:80->80/tcp"}"#,
            "\n",
            r#"{"ID":"def456","Names":"/db,/alias","Image":"postgres:17","State":"exited","Status":"Exited (0) 1 hour ago","Ports":""}"#
        );

        let containers = parse_list(output).expect("valid docker output");

        assert_eq!(containers.len(), 2);
        assert_eq!(containers[0].name, "db");
        assert_eq!(containers[0].image, "postgres:17");
        assert_eq!(containers[0].state, "exited");
        assert_eq!(containers[0].ports, "");
        assert_eq!(containers[1].id, "abc123");
        assert_eq!(containers[1].name, "web");
        assert_eq!(containers[1].state, "running");
    }

    #[test]
    fn rejects_invalid_docker_output() {
        assert!(parse_list("not json").is_err());
    }

    #[test]
    fn validates_container_ids() {
        assert!(valid_container_id("abc123"));
        assert!(valid_container_id("my_container-1"));
        assert!(!valid_container_id(""));
        assert!(!valid_container_id("--all"));
        assert!(!valid_container_id("bad id"));
        assert!(!valid_container_id("../../etc"));
    }
}
