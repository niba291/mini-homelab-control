use std::{
    io::{Read, Write},
    path::{Path, PathBuf},
    thread,
};

use anyhow::{Context, Result};
use axum::extract::ws::{Message, WebSocket};
use futures_util::{SinkExt, StreamExt};
use portable_pty::{native_pty_system, CommandBuilder, ExitStatus, PtySize};
use serde::Deserialize;
use tokio::sync::{mpsc, oneshot};

const READ_BUFFER: usize = 8192;
const OUTPUT_CHANNEL: usize = 128;
const MIN_COLS: u16 = 2;
const MAX_COLS: u16 = 500;
const MIN_ROWS: u16 = 2;
const MAX_ROWS: u16 = 200;

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum ClientControl {
    Resize { cols: u16, rows: u16 },
    Ping,
}

fn shell_program() -> String {
    for key in ["POCKET_SHELL", "SHELL"] {
        if let Ok(value) = std::env::var(key) {
            let value = value.trim();
            if !value.is_empty() {
                return value.to_string();
            }
        }
    }

    for candidate in ["/bin/bash", "/bin/sh", "/system/bin/sh"] {
        if Path::new(candidate).exists() {
            return candidate.to_string();
        }
    }

    "sh".to_string()
}

fn exit_message(status: &ExitStatus) -> Message {
    let payload = serde_json::json!({
        "type": "exit",
        "code": status.exit_code(),
        "signal": status.signal(),
    });

    Message::Text(payload.to_string().into())
}

fn resize_size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        rows: rows.clamp(MIN_ROWS, MAX_ROWS),
        cols: cols.clamp(MIN_COLS, MAX_COLS),
        pixel_width: 0,
        pixel_height: 0,
    }
}

pub async fn run(socket: WebSocket, cwd: PathBuf, size: PtySize) -> Result<()> {
    let pty_system = native_pty_system();
    let pair = pty_system.openpty(size).context("failed to open pty")?;

    let shell = shell_program();
    let mut command = CommandBuilder::new(&shell);
    command.cwd(cwd);
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");
    command.env("POCKET_TERMINAL", "1");

    let mut child = pair
        .slave
        .spawn_command(command)
        .with_context(|| format!("failed to spawn shell `{shell}`"))?;

    let pid = child.process_id();
    let mut killer = child.clone_killer();

    let mut reader = pair
        .master
        .try_clone_reader()
        .context("failed to clone pty reader")?;
    let mut writer = pair.master.take_writer().context("failed to take pty writer")?;

    drop(pair.slave);

    let (output_tx, mut output_rx) = mpsc::channel::<Message>(OUTPUT_CHANNEL);
    thread::spawn(move || {
        let mut buffer = [0u8; READ_BUFFER];

        loop {
            match reader.read(&mut buffer) {
                Ok(0) => break,
                Ok(read) => {
                    let chunk = Message::Binary(buffer[..read].to_vec().into());
                    if output_tx.blocking_send(chunk).is_err() {
                        break;
                    }
                }
                Err(err) if err.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(_) => break,
            }
        }
    });

    let (input_tx, mut input_rx) = mpsc::channel::<Vec<u8>>(64);
    thread::spawn(move || {
        while let Some(chunk) = input_rx.blocking_recv() {
            if writer.write_all(&chunk).is_err() {
                break;
            }
            if writer.flush().is_err() {
                break;
            }
        }
    });

    let (exit_tx, mut exit_rx) = oneshot::channel::<std::io::Result<ExitStatus>>();
    thread::spawn(move || {
        let status = child.wait();
        let _ = exit_tx.send(status);
    });

    let (mut sink, mut stream) = socket.split();
    let mut exit_status: Option<ExitStatus> = None;
    let mut exit_seen = false;

    loop {
        tokio::select! {
            status = &mut exit_rx, if !exit_seen => {
                exit_seen = true;
                if let Ok(Ok(status)) = status {
                    exit_status = Some(status);
                }
            }
            outgoing = output_rx.recv() => {
                match outgoing {
                    Some(message) => {
                        if sink.send(message).await.is_err() {
                            break;
                        }
                    }
                    None => {
                        if exit_status.is_none()
                            && let Ok(status) = exit_rx.try_recv()
                        {
                            exit_status = status.ok();
                        }

                        if let Some(status) = exit_status {
                            let _ = sink.send(exit_message(&status)).await;
                        }

                        let _ = sink.send(Message::Close(None)).await;
                        break;
                    }
                }
            }
            incoming = stream.next() => {
                match incoming {
                    Some(Ok(Message::Binary(data))) => {
                        if input_tx.send(data.to_vec()).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Text(text))) => {
                        match serde_json::from_str::<ClientControl>(text.as_str()) {
                            Ok(ClientControl::Resize { cols, rows }) => {
                                let _ = pair.master.resize(resize_size(cols, rows));
                            }
                            Ok(ClientControl::Ping) => {}
                            Err(_) => {}
                        }
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Ok(_)) => {}
                    Some(Err(_)) => break,
                }
            }
        }
    }

    drop(input_tx);
    let _ = killer.kill();

    if let Some(pid) = pid {
        unsafe {
            libc::kill(-(pid as libc::pid_t), libc::SIGHUP);
        }
    }

    drop(output_rx);
    drop(pair.master);

    Ok(())
}
