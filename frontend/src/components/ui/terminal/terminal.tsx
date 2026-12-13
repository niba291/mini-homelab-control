"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { TEXT } from "@/config/texts";
import { useSavedCommands } from "@/hooks/use-saved-commands";
import { useSettings } from "@/hooks/use-settings";
import { matchesShortcut } from "@/config/shortcuts";
import type {
  InteractiveTerminalHandle,
  InteractiveTerminalStatus,
} from "@/hooks/use-interactive-terminal";
import TerminalHeader from "@/components/ui/terminal/terminal-header";
import TerminalCommandPanel from "@/components/ui/terminal/terminal-command-panel";
import TerminalSaveDialog from "@/components/ui/terminal/terminal-save-dialog";
import TerminalParametersDialog from "@/components/ui/terminal/terminal-parameters-dialog";

const TerminalInteractive = dynamic(
  () => import("@/components/ui/terminal/terminal-interactive"),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 items-center justify-center text-xs font-mono text-terminal-muted">
        {TEXT.terminal.interactiveConnecting}
      </div>
    ),
  }
);

interface TerminalProps {
  cwd?: string;
}

export default function Terminal({ cwd }: TerminalProps) {
  const [commandsOpen, setCommandsOpen] = useState(false);
  const [interactiveStatus, setInteractiveStatus] =
    useState<InteractiveTerminalStatus>("connecting");

  const interactiveRef = useRef<InteractiveTerminalHandle | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const saveCurrentRef = useRef<() => void>(() => {});

  const { settings, shortcuts } = useSettings();
  const closeCombo = shortcuts["close"] ?? "Escape";
  const saveCombo = shortcuts["terminal:save"] ?? "Ctrl+S";

  const saved = useSavedCommands({
    runCommand: (command) => {
      interactiveRef.current?.runCommand(command);
      setCommandsOpen(false);
    },
    fillInput: (value) => {
      interactiveRef.current?.runCommand(value, false);
      setCommandsOpen(false);
    },
    onSaved: () => setCommandsOpen(true),
  });

  const { openSaveDialog } = saved;

  const saveCurrent = useCallback(() => {
    openSaveDialog(interactiveRef.current?.getSelection() ?? "");
  }, [openSaveDialog]);

  useEffect(() => {
    saveCurrentRef.current = saveCurrent;
  }, [saveCurrent]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[role='dialog']")) return;

      const root = rootRef.current;
      const focused = document.activeElement;
      if (!root || !focused || !root.contains(focused)) return;

      if (settings.terminalShortcuts && matchesShortcut(event, saveCombo)) {
        event.preventDefault();
        event.stopPropagation();
        saveCurrentRef.current();
        return;
      }

      if (event.key === closeCombo && commandsOpen) {
        event.preventDefault();
        event.stopPropagation();
        setCommandsOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [closeCombo, commandsOpen, saveCombo, settings.terminalShortcuts]);

  const displayCwd = cwd
    ? cwd.startsWith("/")
      ? cwd
      : `/${cwd}`
    : "/";

  return (
    <div
      ref={rootRef}
      className="relative flex flex-col h-full min-h-0 bg-terminal-bg overflow-hidden"
      onClick={(event) => {
        if (window.getSelection()?.toString()) return;
        const target = event.target as HTMLElement;
        if (
          target.closest(
            "button, input, textarea, select, [contenteditable='true'], [role='dialog']"
          )
        ) {
          return;
        }
        interactiveRef.current?.focus();
      }}
    >
      <TerminalHeader
        displayCwd={displayCwd}
        online={interactiveStatus === "connected"}
        commandsOpen={commandsOpen}
        onToggleCommands={() => setCommandsOpen((value) => !value)}
        onClear={() => interactiveRef.current?.clearScreen()}
        onStop={() => interactiveRef.current?.interrupt()}
      />

      <div className="flex flex-1 min-h-0 flex-col">
        <TerminalInteractive
          cwd={cwd}
          active
          apiRef={interactiveRef}
          onStatusChange={setInteractiveStatus}
        />
      </div>

      <TerminalCommandPanel
        open={commandsOpen}
        onClose={() => setCommandsOpen(false)}
        savedSearch={saved.savedSearch}
        onSavedSearchChange={saved.setSavedSearch}
        savedCommands={saved.savedCommands}
        filteredSaved={saved.filteredSaved}
        deleteId={saved.deleteId}
        onSaveCurrent={saveCurrent}
        onRunSaved={saved.handleRunSaved}
        onUseSaved={saved.handleUseSaved}
        onEditSaved={(item) => saved.openSaveDialog(item.command, item)}
        onRequestDelete={saved.setDeleteId}
        onCancelDelete={() => saved.setDeleteId(null)}
        onDeleteSaved={saved.handleDeleteSaved}
      />

      <TerminalSaveDialog
        saving={saved.saving}
        saveError={saved.saveError}
        onClose={saved.closeSaveDialog}
        onSubmit={saved.handleSaveSubmit}
        onChange={(patch) =>
          saved.setSaving((current) =>
            current ? { ...current, ...patch } : current
          )
        }
      />

      <TerminalParametersDialog
        parameterizing={saved.parameterizing}
        onClose={() => saved.setParameterizing(null)}
        onSubmit={saved.handleParameterSubmit}
        onValueChange={(name, value) =>
          saved.setParameterizing((current) =>
            current
              ? {
                  ...current,
                  values: { ...current.values, [name]: value },
                }
              : current
          )
        }
      />
    </div>
  );
}
