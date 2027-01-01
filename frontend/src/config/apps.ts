import { ENV } from "@/config/env";

export interface HomelabApp {
  id: string;
  name: string;
  url: string;
}

const STORAGE_KEY = `${ENV.storagePrefix}:apps`;
const MAX_APPS = 100;
const MAX_NAME = 80;
const MAX_URL = 2048;

export function normalizeAppUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const candidate = trimmed.includes("://") ? trimmed : `http://${trimmed}`;

  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function isHomelabApp(value: unknown): value is HomelabApp {
  if (!value || typeof value !== "object") return false;

  const app = value as Partial<HomelabApp>;
  return (
    typeof app.id === "string" &&
    app.id.length > 0 &&
    typeof app.name === "string" &&
    app.name.trim().length > 0 &&
    app.name.length <= MAX_NAME &&
    typeof app.url === "string" &&
    app.url.length <= MAX_URL &&
    normalizeAppUrl(app.url) !== null
  );
}

export function parseStoredApps(value: unknown): HomelabApp[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter(isHomelabApp)
    .slice(0, MAX_APPS)
    .map((app) => ({
      ...app,
      name: app.name.trim(),
      url: normalizeAppUrl(app.url) ?? app.url,
    }));
}

export function readStoredApps(): HomelabApp[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return parseStoredApps(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function writeStoredApps(apps: HomelabApp[]): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(apps.slice(0, MAX_APPS))
    );
  } catch {
    return;
  }
}

export function createAppId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const APP_LIMITS = {
  maxApps: MAX_APPS,
  maxName: MAX_NAME,
  maxUrl: MAX_URL,
};
