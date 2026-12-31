"use client";

import { useEffect, useState } from "react";
import { TEXT } from "@/config/texts";
import { ThemeMode } from "@/config/settings";
import { useSettings } from "@/hooks/use-settings";
import {
  SHORTCUTS,
  ShortcutId,
  comboFromEvent,
} from "@/config/shortcuts";
import { Button } from "@/components/ui/buttons";
import { ICON_COLORS } from "@/config/icons";
import { FILE_FILTERS, FILE_SORT_FIELDS } from "@/config/file-options";
import Icon from "@/components/ui/icon";
import Switch from "@/components/ui/switch";
import SectionLabel from "@/components/ui/section-label";
import { Dialog } from "@/components/ui/overlays";
import type { IconName } from "@/config/icons";
import SettingsColorTab from "@/components/widget/settings-color-tab";
import SettingsDataTab from "@/components/widget/settings-data-tab";

type SettingsTab = "general" | "colors" | "data";

const TABS: { value: SettingsTab; label: string }[] = [
  { value: "general", label: TEXT.settings.tabs.general },
  { value: "colors", label: TEXT.settings.tabs.colors },
  { value: "data", label: TEXT.settings.tabs.data },
];

const THEMES: { value: ThemeMode; label: string; icon: IconName }[] = [
  { value: "system", label: TEXT.settings.themes.system, icon: "themeSystem" },
  { value: "light", label: TEXT.settings.themes.light, icon: "themeLight" },
  { value: "dark", label: TEXT.settings.themes.dark, icon: "themeDark" },
];

type ControlKey =
  | "keyboardNavigation"
  | "swipeNavigation"
  | "terminalShortcuts";

const CONTROLS: { key: ControlKey; label: string; hint: string }[] = [
  {
    key: "keyboardNavigation",
    label: TEXT.settings.keyboardNavigation,
    hint: TEXT.settings.keyboardNavigationHint,
  },
  {
    key: "swipeNavigation",
    label: TEXT.settings.swipeNavigation,
    hint: TEXT.settings.swipeNavigationHint,
  },
  {
    key: "terminalShortcuts",
    label: TEXT.settings.terminalShortcuts,
    hint: TEXT.settings.terminalShortcutsHint,
  },
];

export default function SettingsDialog() {
  const {
    settings,
    updateSetting,
    resetSettings,
    open,
    closeSettings,
    shortcuts,
    updateShortcut,
  } = useSettings();
  const [capturingId, setCapturingId] = useState<ShortcutId | null>(null);
  const [tab, setTab] = useState<SettingsTab>("general");

  useEffect(() => {
    if (!capturingId) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setCapturingId(null);
        return;
      }

      const combo = comboFromEvent(event);
      updateShortcut(capturingId, combo);
      setCapturingId(null);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [capturingId, updateShortcut]);

  return (
    <Dialog
      open={open}
      title={TEXT.settings.title}
      titleId="settings-title"
      onClose={closeSettings}
      closeOnEscape
      closeKey={shortcuts["close"] ?? "Escape"}
      size="xl"
      panelClassName="flex h-[640px] max-h-[85vh] flex-col"
      headerAction={
        <>
          <Button
            variant="ghost"
            size="icon-sm"
            title={TEXT.settings.reset}
            aria-label={TEXT.settings.reset}
            onClick={resetSettings}
          >
            <Icon name="reset" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title={TEXT.common.close}
            aria-label={TEXT.common.close}
            onClick={closeSettings}
          >
            <Icon name="close" className="rotate-45" />
          </Button>
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row md:gap-6">
        <div
          role="tablist"
          aria-label={TEXT.settings.title}
          aria-orientation="vertical"
          className="flex shrink-0 gap-1 rounded-xl bg-surface-muted p-1 md:w-44 md:flex-col md:self-start"
        >
          {TABS.map((item) => {
            const active = tab === item.value;
            return (
              <Button
                key={item.value}
                variant="ghost"
                size="sm"
                active={active}
                role="tab"
                id={`settings-tab-${item.value}`}
                aria-selected={active}
                aria-controls={`settings-panel-${item.value}`}
                className="flex-1 justify-center md:w-full md:flex-none md:justify-start"
                onClick={() => setTab(item.value)}
              >
                {item.label}
              </Button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`settings-panel-${tab}`}
          aria-labelledby={`settings-tab-${tab}`}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto pr-1"
        >
          {tab === "colors" ? (
            <SettingsColorTab />
          ) : tab === "data" ? (
            <SettingsDataTab />
          ) : (
            <div className="space-y-4">
              <section className="rounded-xl border border-border p-4">
                <SectionLabel>{TEXT.settings.appearance}</SectionLabel>
                <p className="mt-1 text-xs text-muted">
                  {TEXT.settings.themeHint}
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {THEMES.map((theme) => {
                    const active = settings.theme === theme.value;

                    return (
                      <Button
                        key={theme.value}
                        variant="secondary"
                        active={active}
                        size="none"
                        className="flex flex-col items-center gap-1.5 rounded-xl px-2 py-3 text-xs"
                        onClick={() => updateSetting("theme", theme.value)}
                        aria-pressed={active}
                      >
                        <span className="text-lg leading-none">
                          <Icon
                            name={theme.icon}
                            className={ICON_COLORS[theme.icon]}
                          />
                        </span>
                        {theme.label}
                      </Button>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-xl border border-border p-4">
                <SectionLabel>{TEXT.settings.fileDefaults}</SectionLabel>
                <p className="mt-1 text-xs text-muted">
                  {TEXT.settings.fileDefaultsHint}
                </p>
                <div className="mt-3 space-y-3">
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-muted-strong">
                      {TEXT.settings.defaultFilter}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {FILE_FILTERS.map((filter) => {
                        const active =
                          settings.defaultTypeFilter === filter.value;
                        return (
                          <Button
                            key={filter.value}
                            variant="secondary"
                            size="none"
                            active={active}
                            aria-pressed={active}
                            className="justify-start gap-2 rounded-lg px-2.5 py-1.5 text-xs"
                            onClick={() =>
                              updateSetting("defaultTypeFilter", filter.value)
                            }
                          >
                            <span className="text-sm leading-none">
                              <Icon
                                name={filter.icon}
                                className={ICON_COLORS[filter.icon]}
                              />
                            </span>
                            {filter.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs font-medium text-muted-strong">
                      {TEXT.settings.defaultSort}
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {FILE_SORT_FIELDS.map((field) => {
                        const active =
                          settings.defaultSortField === field.value;
                        return (
                          <Button
                            key={field.value}
                            variant="secondary"
                            size="none"
                            active={active}
                            aria-pressed={active}
                            className="justify-center rounded-lg px-2 py-1.5 text-xs"
                            onClick={() =>
                              updateSetting("defaultSortField", field.value)
                            }
                          >
                            {field.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                    <div className="min-w-0">
                      <p className="text-sm text-foreground">
                        {TEXT.settings.defaultShowHidden}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {TEXT.viewOptions.hiddenHint}
                      </p>
                    </div>
                    <Switch
                      checked={settings.defaultShowHidden}
                      label={TEXT.settings.defaultShowHidden}
                      onCheckedChange={(value) =>
                        updateSetting("defaultShowHidden", value)
                      }
                    />
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-border p-4">
                <SectionLabel>{TEXT.settings.controls}</SectionLabel>
                <p className="mt-1 text-xs text-muted">
                  {TEXT.settings.controlsHint}
                </p>
                <div className="mt-3 divide-y divide-border">
                  {CONTROLS.map((control) => (
                    <div
                      key={control.key}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="text-sm text-foreground">
                          {control.label}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {control.hint}
                        </p>
                      </div>
                      <Switch
                        checked={settings[control.key]}
                        label={control.label}
                        onCheckedChange={(value) =>
                          updateSetting(control.key, value)
                        }
                      />
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl border border-border p-4">
                <SectionLabel>{TEXT.settings.shortcuts}</SectionLabel>
                <div className="mt-3 divide-y divide-border">
                  {SHORTCUTS.map((shortcut) => (
                    <div
                      key={shortcut.id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <p className="min-w-0 text-sm text-foreground">
                        {shortcut.label}
                      </p>
                      <Button
                        variant="secondary"
                        size="xs-wide"
                        className="min-w-32 justify-center font-mono"
                        onClick={() => setCapturingId(shortcut.id)}
                      >
                        {capturingId === shortcut.id
                          ? "Pulsa una tecla…"
                          : shortcuts[shortcut.id] ?? shortcut.defaultKey}
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
