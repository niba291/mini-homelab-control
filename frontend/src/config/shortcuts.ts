import { ENV } from "@/config/env";

export type ShortcutId =
  | "media:previous"
  | "media:next"
  | "media:fullscreen"
  | "video:rewind"
  | "video:forward"
  | "terminal:save"
  | "close";

export interface ShortcutDefinition {
  id: ShortcutId;
  label: string;
  defaultKey: string;
}

export const SHORTCUTS: ShortcutDefinition[] = [
  { id: "media:previous", label: "Medio anterior", defaultKey: "ArrowLeft" },
  { id: "media:next", label: "Medio siguiente", defaultKey: "ArrowRight" },
  {
    id: "media:fullscreen",
    label: "Pantalla completa",
    defaultKey: "f",
  },
  { id: "video:rewind", label: "Retroceder 5 s", defaultKey: "j" },
  { id: "video:forward", label: "Avanzar 5 s", defaultKey: "l" },
  { id: "terminal:save", label: "Guardar comando", defaultKey: "Ctrl+S" },
  { id: "close", label: "Cerrar", defaultKey: "Escape" },
];

export const DEFAULT_SHORTCUTS = SHORTCUTS.reduce(
  (acc, shortcut) => ({ ...acc, [shortcut.id]: shortcut.defaultKey }),
  {} as Record<ShortcutId, string>
);

export const SHORTCUTS_STORAGE_KEY = `${ENV.storagePrefix}:shortcuts`;

export type ShortcutOverrides = Partial<Record<ShortcutId, string>>;

export function parseShortcutOverrides(value: unknown): ShortcutOverrides {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const record = value as Record<string, unknown>;
  const overrides: ShortcutOverrides = {};
  for (const shortcut of SHORTCUTS) {
    const entry = record[shortcut.id];
    if (typeof entry === "string" && entry.trim()) {
      overrides[shortcut.id] = entry.trim().slice(0, 64);
    }
  }
  return overrides;
}

export function readStoredShortcuts(): ShortcutOverrides {
  if (typeof window === "undefined") return {};

  try {
    const raw = window.localStorage.getItem(SHORTCUTS_STORAGE_KEY);
    if (!raw) return {};
    return parseShortcutOverrides(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function writeStoredShortcuts(overrides: ShortcutOverrides): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    return;
  }
}

export function resolveShortcut(
  id: ShortcutId,
  overrides: ShortcutOverrides
): string {
  const value = overrides[id];
  if (value) return value;
  const shortcut = SHORTCUTS.find((item) => item.id === id);
  return shortcut ? shortcut.defaultKey : "Escape";
}

export interface ShortcutEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

export function matchesShortcut(
  event: ShortcutEventLike,
  combo: string
): boolean {
  const trimmed = combo.trim().toLowerCase();
  const separatorIndex = trimmed.lastIndexOf("+");
  const key = (
    separatorIndex >= 0 ? trimmed.slice(separatorIndex + 1) : trimmed
  ).toLowerCase();
  const modifier = separatorIndex >= 0 ? trimmed.slice(0, separatorIndex) : "";

  const hasModifier = Boolean(event.ctrlKey || event.metaKey);
  const modifierOk =
    modifier === ""
      ? !hasModifier
      : modifier === "ctrl" || modifier === "control"
        ? hasModifier
        : Boolean(event.metaKey);

  return Boolean(key) && event.key.toLowerCase() === key && modifierOk && !event.altKey;
}

export function comboFromEvent(
  event: ShortcutEventLike
): string {
  const hasModifier = Boolean(event.ctrlKey || event.metaKey);
  const key = hasModifier ? event.key.toUpperCase() : event.key;
  return hasModifier ? `Ctrl+${key}` : key;
}
