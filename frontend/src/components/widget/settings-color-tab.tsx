"use client";

import { TEXT } from "@/config/texts";
import {
  COLOR_FIELD_KEYS,
  COLOR_PRESETS,
  ColorFieldKey,
  applyColorPreset,
  colorFieldValue,
  setColorField,
} from "@/config/colors";
import { useSettings } from "@/hooks/use-settings";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import SectionLabel from "@/components/ui/section-label";
import { cn } from "@/utils/cn";

export default function SettingsColorTab() {
  const { settings, resolvedTheme, updateSetting } = useSettings();
  const primary = colorFieldValue(settings.colors, resolvedTheme, "primary");

  const changeColor = (key: ColorFieldKey, value: string) => {
    updateSetting(
      "colors",
      setColorField(settings.colors, resolvedTheme, key, value)
    );
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SectionLabel>{TEXT.settings.colors.title}</SectionLabel>
            <span className="rounded-full bg-surface-muted px-2.5 py-1 text-[11px] text-muted-strong">
              {resolvedTheme === "light"
                ? TEXT.settings.themes.light
                : TEXT.settings.themes.dark}
            </span>
          </div>
          <Button
            variant="ghost"
            size="xs"
            onClick={() =>
              updateSetting("colors", {
                light: {},
                dark: {},
              })
            }
          >
            <Icon name="reset" /> {TEXT.settings.colors.reset}
          </Button>
        </div>
        <p className="mt-1 text-xs text-muted">{TEXT.settings.colors.hint}</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {COLOR_FIELD_KEYS.map((key) => {
            const value = colorFieldValue(settings.colors, resolvedTheme, key);
            return (
              <label
                key={key}
                className="flex cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2.5 transition-colors hover:bg-surface-hover"
              >
                <input
                  type="color"
                  value={value}
                  aria-label={TEXT.settings.colors.fields[key]}
                  onChange={(event) => changeColor(key, event.target.value)}
                  className="h-9 w-9 shrink-0 cursor-pointer appearance-none rounded-lg border border-border-control bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-lg [&::-webkit-color-swatch]:border-0 [&::-moz-color-swatch]:rounded-lg [&::-moz-color-swatch]:border-0"
                />
                <span className="min-w-0">
                  <span className="block text-sm text-foreground">
                    {TEXT.settings.colors.fields[key]}
                  </span>
                  <span className="block font-mono text-[11px] text-muted">
                    {value.toUpperCase()}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-border p-4">
        <SectionLabel>{TEXT.settings.colors.presets}</SectionLabel>
        <p className="mt-1 text-xs text-muted">
          {TEXT.settings.colors.presetsHint}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {COLOR_PRESETS.map((preset) => {
            const active =
              primary.toLowerCase() === preset[resolvedTheme].toLowerCase();
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.label}
                aria-label={preset.label}
                aria-pressed={active}
                onClick={() =>
                  updateSetting(
                    "colors",
                    applyColorPreset(settings.colors, preset)
                  )
                }
                className={cn(
                  "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors",
                  active
                    ? "border-primary bg-primary-soft text-primary-strong"
                    : "border-border text-muted-strong hover:bg-surface-hover"
                )}
              >
                <span
                  className="h-5 w-5 shrink-0 rounded-full border border-border-control"
                  style={{ backgroundColor: preset[resolvedTheme] }}
                />
                <span className="truncate">{preset.label}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
