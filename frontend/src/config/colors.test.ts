import { describe, expect, it } from "vitest";
import {
  applyColorPreset,
  colorFieldValue,
  COLOR_PRESETS,
  DEFAULT_COLOR_SETTINGS,
  readStoredColors,
  setColorField,
} from "@/config/colors";

describe("color settings", () => {
  it("derives variables for a custom primary color", () => {
    const next = setColorField(
      DEFAULT_COLOR_SETTINGS,
      "light",
      "primary",
      "#16a34a"
    );

    expect(next.light.primary).toBe("#16a34a");
    expect(next.light["primary-solid"]).toBe("#16a34a");
    expect(next.light["primary-soft"]).toBe("#e3f4e9");
    expect(next.dark).toEqual({});
  });

  it("updates base fields and applies presets to both themes", () => {
    const withBackground = setColorField(
      DEFAULT_COLOR_SETTINGS,
      "dark",
      "background",
      "#101010"
    );
    expect(withBackground.dark.canvas).toBe("#101010");
    expect(
      colorFieldValue(withBackground, "dark", "background")
    ).toBe("#101010");

    const preset = COLOR_PRESETS.find((item) => item.id === "violet")!;
    const applied = applyColorPreset(withBackground, preset);
    expect(applied.light.primary).toBe(preset.light);
    expect(applied.dark.primary).toBe(preset.dark);
    expect(applied.dark.canvas).toBe("#101010");
  });

  it("filters unknown keys and non-hex stored values", () => {
    const colors = readStoredColors({
      light: { primary: "#ABCDEF", bad: "#fff", background: "red" },
      dark: { surface: "#111111" },
    });

    expect(colors.light).toEqual({ primary: "#abcdef" });
    expect(colors.dark).toEqual({ surface: "#111111" });
    expect(readStoredColors(null)).toEqual({ light: {}, dark: {} });
  });
});
