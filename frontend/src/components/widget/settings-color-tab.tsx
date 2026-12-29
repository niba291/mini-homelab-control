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
  const primary = colorFieldValue(
    settings.colors,
    resolvedTheme,
    "primary"
  );

  const changeColor = (key: ColorFieldKey, value: string) => {
    updateSetting(
      "colors",
      setColorField(settings.colors, resolvedTheme, key, value)
    );
  };

  return (
    <div className="space-y-5">
      <section>
        <SectionLabel>{TEXT.settings.colors.title}</SectionLabel>
        <p className="mt-1 text-xs text-muted">
          {TEXT.settings.colors.hint}
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {COLOR_FIELD_KEYS.map((key) => {
            const value = colorFieldValue(settings.colors, resolvedTheme, key);
            return (
              <label
                key={key}
                className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
              >
                <span className="text-sm text-foreground">
                  {TEXT.settings.colors.fields[key]}
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-muted">
                    {value.toUpperCase()}
                  </span>
                  <input
                    type="color"
                    value={value}
                    aria-label={TEXT.settings.colors.fields[key]}
                    onChange={(event) => changeColor(key, event.target.value)}
                    className="h-7 w-9 cursor-pointer rounded border border-border-control bg-transparent p-0"
                  />
                </span>
              </label>
            );
          })}
        </div>
      </section>

      <section>
        <SectionLabel>{TEXT.settings.colors.presets}</SectionLabel>
        <p className="mt-1 text-xs text-muted">
          {TEXT.settings.colors.presetsHint}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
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
                  updateSetting("colors", applyColorPreset(settings.colors, preset))
                }
                style={{ backgroundColor: preset[resolvedTheme] }}
                className={cn(
                  "h-8 w-8 rounded-full border-2 transition-transform hover:scale-110",
                  active
                    ? "border-primary ring-2 ring-primary/40"
                    : "border-border-control"
                )}
              />
            );
          })}
        </div>
      </section>

      <div className="flex justify-end">
        <Button
          variant="secondary"
          size="sm"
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
    </div>
  );
}
