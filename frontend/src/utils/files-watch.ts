import { ENV } from "@/config/env";

const DEFAULT_BACKEND_PORT = 8080;

function wsBaseUrl(): string {
  if (ENV.terminalWsUrl) {
    return ENV.terminalWsUrl.replace(/\/+$/, "");
  }

  if (typeof window === "undefined") {
    return `ws://localhost:${DEFAULT_BACKEND_PORT}`;
  }

  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.hostname}:${DEFAULT_BACKEND_PORT}`;
}

export function filesWatchSocketUrl(path: string): string {
  const params = new URLSearchParams();
  if (path) params.set("path", path);
  return `${wsBaseUrl()}/api/files/watch?${params.toString()}`;
}
