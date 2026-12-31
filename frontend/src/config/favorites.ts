import { ENV } from "@/config/env";

export type FavoriteKind = "folder" | "file";

export interface FavoriteItem {
  path: string;
  name: string;
  kind: FavoriteKind;
}

const STORAGE_KEY = `${ENV.storagePrefix}:favorites`;
const MAX_ITEMS = 100;
const MAX_NAME = 255;

function isFavoriteKind(value: unknown): value is FavoriteKind {
  return value === "folder" || value === "file";
}

function parseFavoriteItem(value: unknown): FavoriteItem | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const item = value as Partial<FavoriteItem>;
  if (
    typeof item.path !== "string" ||
    !item.path ||
    typeof item.name !== "string" ||
    !item.name.trim() ||
    !isFavoriteKind(item.kind)
  ) {
    return null;
  }

  return {
    path: item.path,
    name: item.name.trim().slice(0, MAX_NAME),
    kind: item.kind,
  };
}

export function parseFavoriteItems(value: unknown): FavoriteItem[] {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const items: FavoriteItem[] = [];
  for (const raw of value) {
    const item = parseFavoriteItem(raw);
    if (!item || seen.has(item.path)) continue;
    seen.add(item.path);
    items.push(item);
    if (items.length >= MAX_ITEMS) break;
  }
  return items;
}

export function readFavoriteItems(): FavoriteItem[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return parseFavoriteItems(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function writeFavoriteItems(items: FavoriteItem[]): void {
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

export function isFavorite(path: string): boolean {
  return readFavoriteItems().some((item) => item.path === path);
}

export function removeFavorite(path: string): void {
  writeFavoriteItems(
    readFavoriteItems().filter((item) => item.path !== path)
  );
}

export function toggleFavorite(
  path: string,
  name: string,
  kind: FavoriteKind
): boolean {
  const items = readFavoriteItems();
  if (items.some((item) => item.path === path)) {
    writeFavoriteItems(items.filter((item) => item.path !== path));
    return false;
  }

  if (!path || !name.trim()) return false;

  writeFavoriteItems([
    {
      path,
      name: name.trim().slice(0, MAX_NAME),
      kind,
    },
    ...items,
  ]);
  return true;
}
