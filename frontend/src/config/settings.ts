import { ENV } from "@/config/env";
import {
  ColorSettings,
  DEFAULT_COLOR_SETTINGS,
  readStoredColors,
} from "@/config/colors";
import { isFileSortField, isFileTypeFilter } from "@/config/file-options";
import type { FileSortField } from "@/utils/api";
import type { FileTypeFilter } from "@/utils/media";

export type ThemeMode = "system" | "light" | "dark";

export interface Settings {
  theme: ThemeMode;
  colors: ColorSettings;
  defaultTypeFilter: FileTypeFilter;
  defaultShowHidden: boolean;
  defaultSortField: FileSortField;
  keyboardNavigation: boolean;
  swipeNavigation: boolean;
  terminalShortcuts: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  colors: DEFAULT_COLOR_SETTINGS,
  defaultTypeFilter: "all",
  defaultShowHidden: false,
  defaultSortField: "name",
  keyboardNavigation: true,
  swipeNavigation: true,
  terminalShortcuts: true,
};

export const SETTINGS_STORAGE_KEY = `${ENV.storagePrefix}:settings`;

function isThemeMode(value: unknown): value is ThemeMode {
  return value === "system" || value === "light" || value === "dark";
}

export function readStoredSettings(): Settings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;

  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;

    const parsed = JSON.parse(raw) as Partial<Settings>;

    return {
      theme: isThemeMode(parsed.theme) ? parsed.theme : DEFAULT_SETTINGS.theme,
      colors: readStoredColors(parsed.colors),
      defaultTypeFilter: isFileTypeFilter(parsed.defaultTypeFilter)
        ? parsed.defaultTypeFilter
        : DEFAULT_SETTINGS.defaultTypeFilter,
      defaultShowHidden:
        typeof parsed.defaultShowHidden === "boolean"
          ? parsed.defaultShowHidden
          : DEFAULT_SETTINGS.defaultShowHidden,
      defaultSortField: isFileSortField(parsed.defaultSortField)
        ? parsed.defaultSortField
        : DEFAULT_SETTINGS.defaultSortField,
      keyboardNavigation:
        typeof parsed.keyboardNavigation === "boolean"
          ? parsed.keyboardNavigation
          : DEFAULT_SETTINGS.keyboardNavigation,
      swipeNavigation:
        typeof parsed.swipeNavigation === "boolean"
          ? parsed.swipeNavigation
          : DEFAULT_SETTINGS.swipeNavigation,
      terminalShortcuts:
        typeof parsed.terminalShortcuts === "boolean"
          ? parsed.terminalShortcuts
          : DEFAULT_SETTINGS.terminalShortcuts,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function resolveTheme(theme: ThemeMode): "light" | "dark" {
  if (theme === "light" || theme === "dark") return theme;
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function buildThemeScript(): string {
  return `(function(){try{var raw=localStorage.getItem(${JSON.stringify(
    SETTINGS_STORAGE_KEY
  )});var theme="system";var colors=null;if(raw){var parsed=JSON.parse(raw);if(parsed&&typeof parsed.theme==="string")theme=parsed.theme;if(parsed&&parsed.colors)colors=parsed.colors}if(theme!=="light"&&theme!=="dark"){theme=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}var root=document.documentElement;root.setAttribute("data-theme",theme);if(colors&&colors[theme]){var overrides=colors[theme];for(var key in overrides){if(/^[a-z-]+$/.test(key)&&/^#[0-9a-fA-F]{6}$/.test(overrides[key]))root.style.setProperty("--"+key,overrides[key])}}}catch(e){}})()`;
}
