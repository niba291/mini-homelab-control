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
import Icon from "@/components/ui/icon";
import Switch from "@/components/ui/switch";
import SectionLabel from "@/components/ui/section-label";
import { Dialog } from "@/components/ui/overlays";
import type { IconName } from "@/config/icons";
import SettingsColorTab from "@/components/widget/settings-color-tab";

type SettingsTab = "general" | "colors";

const TABS: { value: SettingsTab; label: string }[] = [
  { value: "general", label: TEXT.settings.tabs.general },
  { value: "colors", label: TEXT.settings.tabs.colors },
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
      size="lg"
      actions={
        <>
          <Button variant="ghost" size="sm" onClick={resetSettings}>
            <Icon name="reset" /> <span className="max-[801px]:hidden">{TEXT.settings.reset}</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={closeSettings}>
            <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">{TEXT.common.close}</span>
          </Button>
        </>
      }
    >
      <div
        role="tablist"
        aria-label={TEXT.settings.title}
        className="mb-4 flex gap-2 border-b border-border pb-3"
      >
        {TABS.map((item) => {
          const active = tab === item.value;
          return (
            <Button
              key={item.value}
              variant={active ? "secondary" : "ghost"}
              size="sm"
              active={active}
              role="tab"
              id={`settings-tab-${item.value}`}
              aria-selected={active}
              aria-controls={`settings-panel-${item.value}`}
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
        className="max-h-[65vh] space-y-5 overflow-y-auto pr-1"
      >
        {tab === "colors" ? (
          <SettingsColorTab />
        ) : (
          <>
        <section>
          <SectionLabel>{TEXT.settings.appearance}</SectionLabel>
          <p className="mt-1 text-xs text-muted">{TEXT.settings.themeHint}</p>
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
                    <Icon name={theme.icon} className={ICON_COLORS[theme.icon]} />
                  </span>
                  {theme.label}
                </Button>
              );
            })}
          </div>
        </section>

        <section>
          <SectionLabel>{TEXT.settings.controls}</SectionLabel>
          <p className="mt-1 text-xs text-muted">
            {TEXT.settings.controlsHint}
          </p>
          <div className="mt-2 space-y-1">
            {CONTROLS.map((control) => (
              <div
                key={control.key}
                className="flex items-center justify-between gap-3 rounded-lg px-1 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm text-foreground">{control.label}</p>
                  <p className="text-[11px] text-muted">{control.hint}</p>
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

        <section>
          <SectionLabel>{TEXT.settings.shortcuts}</SectionLabel>
          <div className="mt-2 space-y-1.5">
            {SHORTCUTS.map((shortcut) => (
              <div
                key={shortcut.id}
                className="flex items-center justify-between gap-3 rounded-lg px-1 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm text-foreground">{shortcut.label}</p>
                </div>
                <Button
                  variant="secondary"
                  size="xs"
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
          </>
        )}
      </div>
    </Dialog>
  );
}
