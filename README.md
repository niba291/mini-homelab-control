# Mini HomeLab Control

Self-hosted file management and administration platform for home labs. Runs on Linux and Android/Termux with web and console access.

## Overview

Mini Control Termux allows you to manage and access files stored on your Android device remotely through a web-based interface.

## Features

- Remote file management.
- Self-hosted architecture.
- Web-based interface.
- Runs on Android using Termux or Linux.

## Tech Stack

- **Backend:** Rust
- **Frontend:** Next.js
- **Environment:** Termux

## Configuration

The frontend proxies every `/api/*` request to the backend. By default it uses `http://127.0.0.1:8080`; set `BACKEND_URL` to point it at another host:

```bash
BACKEND_URL=http://192.168.1.71:8080 npm run dev
```

### Backend

The backend reads these environment variables:

| Variable | Default | Range |
| --- | --- | --- |
| `POCKET_HOST` | `127.0.0.1` | dirección de escucha |
| `POCKET_PORT` | `8080` | puerto |
| `POCKET_THUMB_WIDTH` | `320` | 64-1024 |
| `POCKET_THUMB_CACHE_MB` | `512` | 1-10240 |
| `POCKET_THUMB_CONCURRENCY` | `2` | 1-8 |
| `POCKET_THUMB_TIMEOUT_SECS` | `15` | 1-120 |
| `POCKET_THUMB_FAILURE_TTL_SECS` | `3600` | 1-604800 |
| `POCKET_THUMB_RETRY_TTL_SECS` | `60` | 1-3600 |
| `POCKET_THUMB_TMP_TTL_SECS` | `300` | 1-86400 |
| `POCKET_THUMB_PRUNE_INTERVAL_SECS` | `600` | 1-86400 |
| `POCKET_TERMINAL_SESSIONS` | `4` | 1-16 |
| `POCKET_TERMINAL_ORIGINS` | — | lista separada por comas |
| `POCKET_SHELL` | `$SHELL` | ruta o nombre del shell |

The API has no built-in authentication. The backend binds to `127.0.0.1` by default; for LAN or remote access, use a private network such as Tailscale or put it behind an authenticating reverse proxy, and set `POCKET_HOST=0.0.0.0` only when you need it.

Thumbnail cache pruning is FIFO by file creation time (the `.jpg` mtime): when the cache exceeds `POCKET_THUMB_CACHE_MB`, the oldest entries are deleted first. A cache hit does not refresh the entry. The cache is pruned at startup and then every `POCKET_THUMB_PRUNE_INTERVAL_SECS` seconds.

Generation failures are cached by type: deterministic failures (for example a corrupt file) for `POCKET_THUMB_FAILURE_TTL_SECS` seconds, and transient failures (timeout or a command that cannot start) for `POCKET_THUMB_RETRY_TTL_SECS` seconds. Orphaned temporary files are removed after `POCKET_THUMB_TMP_TTL_SECS` seconds.

Images and videos are never upscaled: when the source is narrower than `POCKET_THUMB_WIDTH`, the original width is kept. PDF pages are rendered to exactly `POCKET_THUMB_WIDTH` pixels wide, so small pages are upscaled. Conditional requests accept strong and weak validators, comma-separated lists, and `*` in `If-None-Match`.

Thumbnail and download endpoints canonicalize the requested path and refuse files outside `POCKET_ROOT`, including symlinks that point outside it. The web client appends `v=<modified>-<size>` to thumbnail URLs so an edited file bypasses the browser cache immediately.

### Terminal (PTY)

The terminal is a single interactive shell backed by a real pseudo-terminal, rendered with `@xterm/xterm`. It connects directly to `GET /api/terminal/ws`, because Next.js rewrites do not upgrade WebSocket connections. The saved-commands panel still works: running an entry writes it into the shell, and using it fills the shell prompt without pressing Enter. Command history and completion come from the shell itself.

By default the browser uses `ws://<current-host>:8080/api/terminal/ws` (or `wss://` when the page is served over HTTPS). Set `NEXT_PUBLIC_TERMINAL_WS_URL` to a full URL to point it somewhere else:

```bash
NEXT_PUBLIC_TERMINAL_WS_URL=ws://192.168.1.71:8080 npm run build
```

The backend must be reachable on the WebSocket port. The endpoint validates `cwd` inside `POCKET_ROOT`, limits concurrent sessions with `POCKET_TERMINAL_SESSIONS`, and only accepts browser origins that match the request host or `POCKET_TERMINAL_ORIGINS` (comma-separated full origins such as `http://192.168.1.20:3000`). A full protocol description is in `docs/api/TERMINAL/WEBSOCKET.yml`.

## Development

The PDF viewer loads CMaps and standard fonts locally from `frontend/public/pdfjs/`. Those assets come from `pdfjs-dist` and are copied by the `postinstall` script (`npm run pdfjs:assets` also runs it on demand). They add about 2.5 MB and keep the viewer offline-friendly on Termux, without requests to external CDNs.

Run backend checks and tests plus the frontend typecheck and lint with:

```bash
./scripts/check.sh
```

The CI workflow installs `ffmpeg` and `poppler-utils` and runs the same script.
