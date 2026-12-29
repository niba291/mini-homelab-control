"use client";

import { TEXT } from "@/config/texts";
import {
  BACKGROUND_PRESETS,
  resolveBackgroundImage,
} from "@/config/backgrounds";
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
import { Input } from "@/components/ui/inputs";
import Icon from "@/components/ui/icon";
import SectionLabel from "@/components/ui/section-label";
import Switch from "@/components/ui/switch";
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
        <SectionLabel>{TEXT.settings.colors.background}</SectionLabel>
        <p className="mt-1 text-xs text-muted">
          {TEXT.settings.colors.backgroundHint}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={settings.backgroundMode === "none"}
            onClick={() =>
              updateSetting("backgroundMode", "none")
            }
            className={cn(
              "flex h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 text-xs transition-colors",
              settings.backgroundMode === "none"
                ? "border-primary bg-primary-soft text-primary-strong"
                : "border-border text-muted-strong hover:bg-surface-hover"
            )}
          >
            <span className="flex h-7 w-full items-center justify-center rounded-lg border border-dashed border-border-control">
              <Icon name="close" className="rotate-45 text-sm" />
            </span>
            {TEXT.settings.colors.backgroundNone}
          </button>
          {BACKGROUND_PRESETS.map((preset) => {
            const active =
              settings.backgroundMode === "preset" &&
              settings.backgroundPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  updateSetting("backgroundMode", "preset");
                  updateSetting("backgroundPreset", preset.id);
                }}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 text-xs transition-colors",
                  active
                    ? "border-primary bg-primary-soft text-primary-strong"
                    : "border-border text-muted-strong hover:bg-surface-hover"
                )}
              >
                <span
                  className="h-7 w-full rounded-lg border border-border-control"
                  style={{ backgroundImage: preset[resolvedTheme] }}
                />
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="mt-3 border-t border-border pt-3">
          <p className="mb-1.5 text-xs font-medium text-muted-strong">
            {TEXT.settings.colors.backgroundImage}
          </p>
          <Input
            value={settings.backgroundImage}
            maxLength={2048}
            aria-label={TEXT.settings.colors.backgroundImage}
            placeholder={TEXT.settings.colors.backgroundImagePlaceholder}
            onChange={(event) => {
              const value = event.target.value;
              updateSetting("backgroundImage", value);
              updateSetting(
                "backgroundMode",
                value.trim() ? "image" : "none"
              );
            }}
            onFocus={() => {
              if (settings.backgroundImage.trim()) {
                updateSetting("backgroundMode", "image");
              }
            }}
          />
          <p className="mt-1.5 text-[11px] text-muted">
            {TEXT.settings.colors.backgroundImageHint}
          </p>
          {settings.backgroundMode === "image" &&
            resolveBackgroundImage(
              settings.backgroundMode,
              settings.backgroundPreset,
              settings.backgroundImage,
              resolvedTheme
            ) && (
              <p className="mt-1 text-[11px] text-primary-strong">
                Imagen de fondo activa
              </p>
            )}
        </div>
      </section>

      <section className="rounded-xl border border-border p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-foreground">
              {TEXT.settings.colors.glass}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {TEXT.settings.colors.glassHint}
            </p>
          </div>
          <Switch
            checked={settings.glass}
            label={TEXT.settings.colors.glass}
            onCheckedChange={(value) => updateSetting("glass", value)}
          />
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
