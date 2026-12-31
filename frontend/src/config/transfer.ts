import { ENV } from "@/config/env";
import {
  HomelabApp,
  parseStoredApps,
  readStoredApps,
  writeStoredApps,
} from "@/config/apps";
import {
  FavoriteItem,
  parseFavoriteItems,
  readFavoriteItems,
  writeFavoriteItems,
} from "@/config/favorites";
import {
  parseRecentItems,
  readRecentItems,
  RecentItem,
  writeRecentItems,
} from "@/config/recent";
import {
  parseStoredSettings,
  readStoredSettings,
  SETTINGS_STORAGE_KEY,
  Settings,
  VIEW_OPTIONS_STORAGE_KEY,
} from "@/config/settings";
import {
  parseShortcutOverrides,
  readStoredShortcuts,
  resolveShortcut,
  SHORTCUTS,
  ShortcutOverrides,
  writeStoredShortcuts,
} from "@/config/shortcuts";
import {
  parseSavedCommands,
  readSavedCommands,
  SavedCommand,
  writeSavedCommands,
} from "@/utils/saved-commands";
import {
  parseHistory,
  readHistory,
  writeHistory,
} from "@/utils/terminal-history";

export interface ViewOptions {
  viewMode: "list" | "grid";
}

export interface WebConfigSnapshot {
  version: 1;
  exportedAt: string;
  settings: Settings;
  shortcuts: ShortcutOverrides;
  savedCommands: SavedCommand[];
  terminalHistory: string[];
  apps: HomelabApp[];
  favorites: FavoriteItem[];
  recent: RecentItem[];
  viewOptions: ViewOptions;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function parseViewOptions(value: unknown): ViewOptions {
  if (!isRecord(value)) return { viewMode: "list" };
  return { viewMode: value.viewMode === "grid" ? "grid" : "list" };
}

function readViewOptions(): ViewOptions {
  try {
    const raw = window.localStorage.getItem(VIEW_OPTIONS_STORAGE_KEY);
    return raw ? parseViewOptions(JSON.parse(raw)) : { viewMode: "list" };
  } catch {
    return { viewMode: "list" };
  }
}

function readShortcutSnapshot(): ShortcutOverrides {
  const overrides = readStoredShortcuts();
  const result: ShortcutOverrides = {};
  for (const shortcut of SHORTCUTS) {
    result[shortcut.id] = resolveShortcut(shortcut.id, overrides);
  }
  return result;
}

export function buildWebConfig(): WebConfigSnapshot {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: readStoredSettings(),
    shortcuts: readShortcutSnapshot(),
    savedCommands: readSavedCommands(),
    terminalHistory: readHistory(),
    apps: readStoredApps(),
    favorites: readFavoriteItems(),
    recent: readRecentItems(),
    viewOptions: readViewOptions(),
  };
}

export function parseWebConfig(raw: string): WebConfigSnapshot | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (
    !isRecord(parsed) ||
    parsed.version !== 1 ||
    !isRecord(parsed.settings) ||
    !isRecord(parsed.shortcuts) ||
    !Array.isArray(parsed.savedCommands) ||
    !Array.isArray(parsed.terminalHistory) ||
    !Array.isArray(parsed.apps) ||
    !isRecord(parsed.viewOptions)
  ) {
    return null;
  }

  return {
    version: 1,
    exportedAt:
      typeof parsed.exportedAt === "string"
        ? parsed.exportedAt
        : new Date().toISOString(),
    settings: parseStoredSettings(parsed.settings),
    shortcuts: parseShortcutOverrides(parsed.shortcuts),
    savedCommands: parseSavedCommands(parsed.savedCommands),
    terminalHistory: parseHistory(parsed.terminalHistory),
    apps: parseStoredApps(parsed.apps),
    favorites:
      parsed.favorites === undefined
        ? readFavoriteItems()
        : parseFavoriteItems(parsed.favorites),
    recent:
      parsed.recent === undefined
        ? readRecentItems()
        : parseRecentItems(parsed.recent),
    viewOptions: parseViewOptions(parsed.viewOptions),
  };
}

export function applyWebConfig(config: WebConfigSnapshot): void {
  window.localStorage.setItem(
    SETTINGS_STORAGE_KEY,
    JSON.stringify(config.settings)
  );
  writeStoredShortcuts(config.shortcuts);
  writeSavedCommands(config.savedCommands);
  writeHistory(config.terminalHistory);
  writeStoredApps(config.apps);
  writeFavoriteItems(config.favorites);
  writeRecentItems(config.recent);
  window.localStorage.setItem(
    VIEW_OPTIONS_STORAGE_KEY,
    JSON.stringify(config.viewOptions)
  );
}

export function downloadWebConfig(): void {
  const content = JSON.stringify(buildWebConfig(), null, 2);
  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const date = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${ENV.storagePrefix}-config-${date}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
