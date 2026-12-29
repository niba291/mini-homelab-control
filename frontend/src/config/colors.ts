export type ColorMode = "light" | "dark";

export type ColorFieldKey =
  | "background"
  | "surface"
  | "sidebar"
  | "foreground"
  | "primary"
  | "border";

export type ColorOverrides = Record<string, string>;

export interface ColorSettings {
  light: ColorOverrides;
  dark: ColorOverrides;
}

export interface ColorPreset {
  id: string;
  label: string;
  light: string;
  dark: string;
}

export const DEFAULT_COLOR_SETTINGS: ColorSettings = {
  light: {},
  dark: {},
};

export const COLOR_FIELD_KEYS: ColorFieldKey[] = [
  "background",
  "surface",
  "sidebar",
  "foreground",
  "primary",
  "border",
];

export const COLOR_DEFAULTS: Record<ColorMode, Record<ColorFieldKey, string>> = {
  light: {
    background: "#f8f9fa",
    surface: "#ffffff",
    sidebar: "#ffffff",
    foreground: "#18181b",
    primary: "#2563eb",
    border: "#e4e4e7",
  },
  dark: {
    background: "#09090b",
    surface: "#18181b",
    sidebar: "#09090b",
    foreground: "#f4f4f5",
    primary: "#60a5fa",
    border: "#27272a",
  },
};

export const COLOR_PRESETS: ColorPreset[] = [
  { id: "blue", label: "Azul", light: "#2563eb", dark: "#60a5fa" },
  { id: "violet", label: "Violeta", light: "#7c3aed", dark: "#a78bfa" },
  { id: "pink", label: "Rosa", light: "#db2777", dark: "#f472b6" },
  { id: "red", label: "Rojo", light: "#dc2626", dark: "#f87171" },
  { id: "orange", label: "Naranja", light: "#ea580c", dark: "#fb923c" },
  { id: "amber", label: "Ámbar", light: "#d97706", dark: "#fbbf24" },
  { id: "green", label: "Verde", light: "#16a34a", dark: "#4ade80" },
  { id: "teal", label: "Turquesa", light: "#0d9488", dark: "#2dd4bf" },
];

export const COLOR_VAR_NAMES = [
  "background",
  "canvas",
  "surface",
  "field",
  "surface-hover",
  "surface-muted",
  "surface-pressed",
  "surface-active",
  "sidebar",
  "foreground",
  "muted-strong",
  "muted",
  "subtle",
  "primary",
  "primary-strong",
  "primary-solid",
  "primary-solid-hover",
  "primary-soft",
  "primary-border",
  "primary-foreground",
  "border",
  "border-control",
  "border-strong",
  "border-subtle",
] as const;

const COLOR_VAR_SET = new Set<string>(COLOR_VAR_NAMES);

type Rgb = [number, number, number];

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

function normalizeHex(value: string): string {
  return value.toLowerCase();
}

function parseHex(value: string): Rgb {
  const hex = normalizeHex(value);
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function toHex(rgb: Rgb): string {
  return `#${rgb
    .map((channel) =>
      Math.round(channel).toString(16).padStart(2, "0")
    )
    .join("")}`;
}

function mixColors(a: string, b: string, amountA: number): string {
  const colorA = parseHex(a);
  const colorB = parseHex(b);
  return toHex([
    colorA[0] * amountA + colorB[0] * (1 - amountA),
    colorA[1] * amountA + colorB[1] * (1 - amountA),
    colorA[2] * amountA + colorB[2] * (1 - amountA),
  ]);
}

function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function contrastFor(background: string): string {
  const [r, g, b] = parseHex(background).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.35 ? "#09090b" : "#ffffff";
}

function buildColorOverrides(
  bases: Partial<Record<ColorFieldKey, string>>,
  mode: ColorMode
): ColorOverrides {
  const palette = { ...COLOR_DEFAULTS[mode], ...bases };
  const raw: ColorOverrides = {};

  if (bases.background) {
    raw.background = bases.background;
    raw.canvas = bases.background;
  }

  if (bases.surface) {
    const surface = bases.surface;
    raw.surface = surface;
    raw.field = surface;
    raw["surface-hover"] = mixColors(surface, palette.foreground, 0.94);
    raw["surface-muted"] = mixColors(surface, palette.foreground, 0.92);
    raw["surface-pressed"] = mixColors(surface, palette.foreground, 0.88);
    raw["surface-active"] = mixColors(surface, palette.foreground, 0.86);
  }

  if (bases.sidebar) {
    raw.sidebar = bases.sidebar;
  }

  if (bases.foreground) {
    const foreground = bases.foreground;
    raw.foreground = foreground;
    raw["muted-strong"] = mixColors(foreground, palette.background, 0.78);
    raw.muted = mixColors(foreground, palette.background, 0.58);
    raw.subtle = mixColors(foreground, palette.background, 0.4);
  }

  if (bases.primary) {
    const primary = bases.primary;
    raw.primary = primary;
    raw["primary-solid"] = primary;
    raw["primary-foreground"] = contrastFor(primary);
    if (mode === "light") {
      raw["primary-strong"] = mixColors(primary, "#000000", 0.88);
      raw["primary-solid-hover"] = mixColors(primary, "#000000", 0.86);
      raw["primary-soft"] = mixColors(primary, "#ffffff", 0.12);
      raw["primary-border"] = mixColors(primary, "#ffffff", 0.3);
    } else {
      raw["primary-strong"] = mixColors(primary, "#ffffff", 0.72);
      raw["primary-solid-hover"] = mixColors(primary, "#ffffff", 0.86);
      raw["primary-soft"] = mixColors(primary, "#18181b", 0.22);
      raw["primary-border"] = mixColors(primary, "#18181b", 0.42);
    }
  }

  if (bases.border) {
    const border = bases.border;
    raw.border = border;
    raw["border-control"] = border;
    raw["border-strong"] = mixColors(border, palette.foreground, 0.93);
    raw["border-subtle"] = mixColors(border, palette.surface, 0.5);
  }

  return raw;
}

export function colorBases(
  overrides: ColorOverrides
): Partial<Record<ColorFieldKey, string>> {
  const bases: Partial<Record<ColorFieldKey, string>> = {};
  for (const key of COLOR_FIELD_KEYS) {
    const value = overrides[key];
    if (isHexColor(value)) bases[key] = normalizeHex(value);
  }
  return bases;
}

export function colorFieldValue(
  colors: ColorSettings,
  mode: ColorMode,
  key: ColorFieldKey
): string {
  const value = colorBases(colors[mode])[key];
  return value ?? COLOR_DEFAULTS[mode][key];
}

export function setColorField(
  colors: ColorSettings,
  mode: ColorMode,
  key: ColorFieldKey,
  value: string
): ColorSettings {
  if (!isHexColor(value)) return colors;
  const bases = colorBases(colors[mode]);
  bases[key] = normalizeHex(value);
  return {
    ...colors,
    [mode]: buildColorOverrides(bases, mode),
  };
}

export function applyColorPreset(
  colors: ColorSettings,
  preset: ColorPreset
): ColorSettings {
  const light = colorBases(colors.light);
  light.primary = normalizeHex(preset.light);
  const dark = colorBases(colors.dark);
  dark.primary = normalizeHex(preset.dark);
  return {
    light: buildColorOverrides(light, "light"),
    dark: buildColorOverrides(dark, "dark"),
  };
}

function parseOverrides(value: unknown): ColorOverrides {
  const result: ColorOverrides = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return result;
  }

  const record = value as Record<string, unknown>;
  for (const key of COLOR_VAR_NAMES) {
    const entry = record[key];
    if (isHexColor(entry)) result[key] = normalizeHex(entry);
  }
  return result;
}

export function readStoredColors(value: unknown): ColorSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { light: {}, dark: {} };
  }

  const record = value as Record<string, unknown>;
  return {
    light: parseOverrides(record.light),
    dark: parseOverrides(record.dark),
  };
}

export function glassOverrides(
  overrides: ColorOverrides,
  mode: ColorMode
): ColorOverrides {
  const palette = { ...COLOR_DEFAULTS[mode], ...colorBases(overrides) };
  const surface = palette.surface;
  const sidebar = palette.sidebar;
  const border = palette.border;

  if (mode === "light") {
    return {
      canvas: "transparent",
      surface: withAlpha(surface, 0.72),
      field: withAlpha(surface, 0.58),
      "surface-hover": withAlpha(surface, 0.45),
      "surface-muted": withAlpha(surface, 0.5),
      "surface-pressed": withAlpha(surface, 0.8),
      "surface-active": withAlpha(surface, 0.86),
      sidebar: withAlpha(sidebar, 0.58),
      border: withAlpha(border, 0.78),
      "border-control": withAlpha(border, 0.78),
      "border-subtle": withAlpha(border, 0.5),
      "border-strong": withAlpha(border, 0.9),
    };
  }

  return {
    canvas: "transparent",
    surface: withAlpha(surface, 0.62),
    field: withAlpha(surface, 0.5),
    "surface-hover": withAlpha(surface, 0.45),
    "surface-muted": withAlpha(surface, 0.5),
    "surface-pressed": withAlpha(surface, 0.7),
    "surface-active": withAlpha(surface, 0.75),
    sidebar: withAlpha(sidebar, 0.58),
    border: withAlpha(border, 0.78),
    "border-control": withAlpha(border, 0.78),
    "border-subtle": withAlpha(border, 0.5),
    "border-strong": withAlpha(border, 0.9),
  };
}

export function applyColorOverrides(
  root: HTMLElement,
  overrides: ColorOverrides,
  mode?: ColorMode,
  glass = false
): void {
  for (const name of COLOR_VAR_NAMES) {
    root.style.removeProperty(`--${name}`);
  }
  for (const [name, value] of Object.entries(overrides)) {
    if (COLOR_VAR_SET.has(name) && isHexColor(value)) {
      root.style.setProperty(`--${name}`, value);
    }
  }
  if (glass && mode) {
    for (const [name, value] of Object.entries(
      glassOverrides(overrides, mode)
    )) {
      root.style.setProperty(`--${name}`, value);
    }
  }
}
