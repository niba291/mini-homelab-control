import { wsBaseUrl } from "@/config/env";

export interface TerminalExitMessage {
  type: "exit";
  code: number;
  signal: string | null;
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

  return `${wsBaseUrl()}/api/terminal/ws?${params.toString()}`;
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
