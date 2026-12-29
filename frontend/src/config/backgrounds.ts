import type { ColorMode } from "@/config/colors";

export type BackgroundMode = "none" | "preset" | "image";

export type BackgroundPresetId =
  | "aurora"
  | "sunset"
  | "ocean"
  | "forest"
  | "lavender";

export interface BackgroundPreset {
  id: BackgroundPresetId;
  label: string;
  light: string;
  dark: string;
}

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: "aurora",
    label: "Aurora",
    light:
      "linear-gradient(135deg, #dbeafe 0%, #ede9fe 50%, #d1fae5 100%)",
    dark: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #052e2b 100%)",
  },
  {
    id: "sunset",
    label: "Atardecer",
    light:
      "linear-gradient(135deg, #fef3c7 0%, #fce7f3 50%, #ede9fe 100%)",
    dark: "linear-gradient(135deg, #431407 0%, #4a044e 50%, #1e1b4b 100%)",
  },
  {
    id: "ocean",
    label: "Océano",
    light:
      "linear-gradient(135deg, #e0f2fe 0%, #ccfbf1 50%, #dbeafe 100%)",
    dark: "linear-gradient(135deg, #082f49 0%, #134e4a 50%, #0c1a3a 100%)",
  },
  {
    id: "forest",
    label: "Bosque",
    light:
      "linear-gradient(135deg, #dcfce7 0%, #d1fae5 50%, #ecfccb 100%)",
    dark: "linear-gradient(135deg, #052e16 0%, #064e3b 50%, #1a2e05 100%)",
  },
  {
    id: "lavender",
    label: "Lavanda",
    light:
      "linear-gradient(135deg, #ede9fe 0%, #fae8ff 50%, #e0e7ff 100%)",
    dark: "linear-gradient(135deg, #2e1065 0%, #4a044e 50%, #1e1b4b 100%)",
  },
];

export function isBackgroundMode(value: unknown): value is BackgroundMode {
  return value === "none" || value === "preset" || value === "image";
}

export function isBackgroundPresetId(
  value: unknown
): value is BackgroundPresetId {
  return BACKGROUND_PRESETS.some((preset) => preset.id === value);
}

export function resolveImageBackground(
  value: string,
  theme: ColorMode
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  let url = trimmed;
  const isExternal =
    /^(https?:|data:|blob:)/i.test(trimmed) || trimmed.startsWith("//");

  if (!isExternal && !trimmed.startsWith("/api/")) {
    const filePath = trimmed.startsWith("file://")
      ? trimmed.slice("file://".length)
      : trimmed;
    url = `/api/files/content?path=${encodeURIComponent(filePath)}`;
  } else if (trimmed.startsWith("/api/files/content")) {
    const queryIndex = trimmed.indexOf("?");
    if (queryIndex !== -1) {
      const base = trimmed.slice(0, queryIndex);
      const params = new URLSearchParams(trimmed.slice(queryIndex + 1));
      const rawPath = params.get("path");
      if (rawPath !== null) {
        let decoded = rawPath;
        try {
          decoded = decodeURIComponent(rawPath);
        } catch {
          decoded = rawPath;
        }
        params.set("path", decoded);
        url = `${base}?${params.toString()}`;
      }
    }
  }

  const overlay =
    theme === "dark" ? "rgba(9, 9, 11, 0.65)" : "rgba(255, 255, 255, 0.55)";
  const escaped = url
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/[\r\n]/g, "");
  return `linear-gradient(${overlay}, ${overlay}), url("${escaped}")`;
}

export function resolveBackgroundImage(
  mode: BackgroundMode,
  presetId: BackgroundPresetId,
  imageUrl: string,
  theme: ColorMode
): string | null {
  if (mode === "preset") {
    const preset = BACKGROUND_PRESETS.find((item) => item.id === presetId);
    return preset ? preset[theme] : null;
  }

  if (mode === "image") {
    return resolveImageBackground(imageUrl, theme);
  }

  return null;
}
