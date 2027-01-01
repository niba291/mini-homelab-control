pub mod routes;
pub(crate) mod size;

mod delete;
mod download;
mod dto;
mod info;
mod list;
mod mkdir;
mod path;
mod range;
mod rename;
mod thumbnail;
mod upload;
mod watch;

use crate::state::AppState;

pub(crate) fn spawn_background_tasks(state: AppState) {
    thumbnail::spawn_pruner(state);
}
