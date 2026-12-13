import { ENV } from "@/config/env";

const DEFAULT_BACKEND_PORT = 8080;

export interface TerminalExitMessage {
  type: "exit";
  code: number;
  signal: string | null;
}

function baseUrl(): string {
  if (ENV.terminalWsUrl) {
    return ENV.terminalWsUrl.replace(/\/+$/, "");
  }

  if (typeof window === "undefined") {
    return `ws://localhost:${DEFAULT_BACKEND_PORT}`;
  }

  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.hostname}:${DEFAULT_BACKEND_PORT}`;
}

export function terminalSocketUrl(
  cwd: string | undefined,
  cols: number,
  rows: number
): string {
  const params = new URLSearchParams();
  if (cwd) params.set("cwd", cwd);
  params.set("cols", String(cols));
  params.set("rows", String(rows));

  return `${baseUrl()}/api/terminal/ws?${params.toString()}`;
}

export function resizePayload(cols: number, rows: number): string {
  return JSON.stringify({ type: "resize", cols, rows });
}

export function parseTerminalControl(raw: string): TerminalExitMessage | null {
  try {
    const data = JSON.parse(raw) as {
      type?: string;
      code?: number;
      signal?: string | null;
    };

    if (data.type === "exit") {
      return {
        type: "exit",
        code: data.code ?? 0,
        signal: data.signal ?? null,
      };
    }
  } catch {
    return null;
  }

  return null;
}
