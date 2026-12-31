import { ENV } from "@/config/env";

export type RecentKind = "folder" | "file";

export interface RecentItem {
  path: string;
  name: string;
  kind: RecentKind;
  visits: number;
  lastVisited: number;
}

const STORAGE_KEY = `${ENV.storagePrefix}:recent`;
const MAX_ITEMS = 50;
const MAX_NAME = 255;

function isRecentKind(value: unknown): value is RecentKind {
  return value === "folder" || value === "file";
}

function parseRecentItem(value: unknown): RecentItem | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const item = value as Partial<RecentItem>;
  if (
    typeof item.path !== "string" ||
    !item.path ||
    typeof item.name !== "string" ||
    !item.name.trim() ||
    !isRecentKind(item.kind) ||
    typeof item.visits !== "number" ||
    !Number.isFinite(item.visits) ||
    typeof item.lastVisited !== "number" ||
    !Number.isFinite(item.lastVisited)
  ) {
    return null;
  }

  return {
    path: item.path,
    name: item.name.trim().slice(0, MAX_NAME),
    kind: item.kind,
    visits: Math.max(1, Math.min(1_000_000, Math.floor(item.visits))),
    lastVisited: item.lastVisited,
  };
}

export function parseRecentItems(value: unknown): RecentItem[] {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const items: RecentItem[] = [];
  for (const raw of value) {
    const item = parseRecentItem(raw);
    if (!item || seen.has(item.path)) continue;
    seen.add(item.path);
    items.push(item);
    if (items.length >= MAX_ITEMS) break;
  }
  return items;
}

export function readRecentItems(): RecentItem[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return parseRecentItems(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function writeRecentItems(items: RecentItem[]): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_ITEMS))
    );
  } catch {
    return;
  }
}

export function recordRecentVisit(
  path: string,
  name: string,
  kind: RecentKind
): void {
  if (!path || !name.trim()) return;

  const items = readRecentItems();
  const existing = items.find((item) => item.path === path);
  const updated: RecentItem = {
    path,
    name: name.trim().slice(0, MAX_NAME),
    kind,
    visits: existing ? Math.min(1_000_000, existing.visits + 1) : 1,
    lastVisited: Date.now(),
  };

  const next = [
    updated,
    ...items.filter((item) => item.path !== path),
  ]
    .sort((a, b) => b.lastVisited - a.lastVisited)
    .slice(0, MAX_ITEMS);
  writeRecentItems(next);
}
