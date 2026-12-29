import { describe, expect, it } from "vitest";
import {
  BACKGROUND_PRESETS,
  isBackgroundMode,
  isBackgroundPresetId,
  resolveBackgroundImage,
} from "@/config/backgrounds";

describe("background options", () => {
  it("validates stored background modes and presets", () => {
    expect(isBackgroundMode("image")).toBe(true);
    expect(isBackgroundMode("video")).toBe(false);
    expect(isBackgroundPresetId("aurora")).toBe(true);
    expect(isBackgroundPresetId("neon")).toBe(false);
  });

  it("resolves presets and image overlays by theme", () => {
    const aurora = BACKGROUND_PRESETS.find((preset) => preset.id === "aurora")!;
    expect(resolveBackgroundImage("preset", "aurora", "", "dark")).toBe(
      aurora.dark
    );
    expect(resolveBackgroundImage("none", "aurora", "", "light")).toBeNull();
    expect(resolveBackgroundImage("image", "aurora", "  ", "light")).toBeNull();

    const image = resolveBackgroundImage(
      "image",
      "aurora",
      "https://example.com/bg.png",
      "dark"
    );
    expect(image).toContain("rgba(9, 9, 11, 0.65)");
    expect(image).toContain('url("https://example.com/bg.png")');
  });
});
