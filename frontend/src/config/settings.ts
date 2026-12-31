import { ENV } from "@/config/env";
import {
  ColorSettings,
  DEFAULT_COLOR_SETTINGS,
  readStoredColors,
} from "@/config/colors";
import {
  BACKGROUND_PRESETS,
  BackgroundMode,
  BackgroundPresetId,
  isBackgroundMode,
  isBackgroundPresetId,
  resolveImageBackground,
} from "@/config/backgrounds";
import { isFileSortField, isFileTypeFilter } from "@/config/file-options";
import type { FileSortField } from "@/utils/api";
import type { FileTypeFilter } from "@/utils/media";

export type ThemeMode = "system" | "light" | "dark";

export interface Settings {
  theme: ThemeMode;
  colors: ColorSettings;
  glass: boolean;
  backgroundMode: BackgroundMode;
  backgroundPreset: BackgroundPresetId;
  backgroundImage: string;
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
  glass: false,
  backgroundMode: "none",
  backgroundPreset: "aurora",
  backgroundImage: "",
  defaultTypeFilter: "all",
  defaultShowHidden: false,
  defaultSortField: "name",
  keyboardNavigation: true,
  swipeNavigation: true,
  terminalShortcuts: true,
};

export const SETTINGS_STORAGE_KEY = `${ENV.storagePrefix}:settings`;
export const VIEW_OPTIONS_STORAGE_KEY = `${ENV.storagePrefix}:view-options`;

function isThemeMode(value: unknown): value is ThemeMode {
  return value === "system" || value === "light" || value === "dark";
}

export function parseStoredSettings(value: unknown): Settings {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return DEFAULT_SETTINGS;
  }

  const parsed = value as Partial<Settings>;

  return {
    theme: isThemeMode(parsed.theme) ? parsed.theme : DEFAULT_SETTINGS.theme,
    colors: readStoredColors(parsed.colors),
    glass: typeof parsed.glass === "boolean" ? parsed.glass : DEFAULT_SETTINGS.glass,
    backgroundMode: isBackgroundMode(parsed.backgroundMode)
      ? parsed.backgroundMode
      : DEFAULT_SETTINGS.backgroundMode,
    backgroundPreset: isBackgroundPresetId(parsed.backgroundPreset)
      ? parsed.backgroundPreset
      : DEFAULT_SETTINGS.backgroundPreset,
    backgroundImage:
      typeof parsed.backgroundImage === "string"
        ? parsed.backgroundImage.slice(0, 2048)
        : DEFAULT_SETTINGS.backgroundImage,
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
}

export function readStoredSettings(): Settings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;

  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return parseStoredSettings(JSON.parse(raw));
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
  const presets: Record<string, Record<string, string>> = {};
  for (const preset of BACKGROUND_PRESETS) {
    presets[preset.id] = { light: preset.light, dark: preset.dark };
  }

  return `(function(){try{var raw=localStorage.getItem(${JSON.stringify(
    SETTINGS_STORAGE_KEY
  )});var theme="system";var colors=null;var glass=false;var backgroundMode="none";var backgroundPreset="";var backgroundImage="";if(raw){var parsed=JSON.parse(raw);if(parsed&&typeof parsed.theme==="string")theme=parsed.theme;if(parsed&&parsed.colors)colors=parsed.colors;if(parsed&&parsed.glass===true)glass=true;if(parsed&&typeof parsed.backgroundMode==="string")backgroundMode=parsed.backgroundMode;if(parsed&&typeof parsed.backgroundPreset==="string")backgroundPreset=parsed.backgroundPreset;if(parsed&&typeof parsed.backgroundImage==="string")backgroundImage=parsed.backgroundImage}if(theme!=="light"&&theme!=="dark"){theme=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}var root=document.documentElement;root.setAttribute("data-theme",theme);if(glass)root.setAttribute("data-glass","true");var bg="";if(backgroundMode==="preset"){var presets=${JSON.stringify(
    presets
  )};var item=presets[backgroundPreset];if(item&&item[theme])bg=item[theme]}else if(backgroundMode==="image"){bg=(${resolveImageBackground.toString()})(backgroundImage,theme)||""}if(bg){root.style.setProperty("--app-background-image",bg);root.setAttribute("data-background","true")}if(colors&&colors[theme]){var overrides=colors[theme];for(var key in overrides){if(/^[a-z-]+$/.test(key)&&/^#[0-9a-fA-F]{6}$/.test(overrides[key]))root.style.setProperty("--"+key,overrides[key])}}}catch(e){}})()`;
}
