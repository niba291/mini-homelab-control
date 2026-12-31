import { ENV } from "@/config/env";

const HISTORY_KEY = `${ENV.storagePrefix}:terminal-history`;

export function parseHistory(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function readHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    return parseHistory(raw ? JSON.parse(raw) : []);
  } catch {
    return [];
  }
}

export function writeHistory(items: string[]) {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
  } catch {
    return;
  }
}
