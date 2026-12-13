"use client";

import { TEXT } from "@/config/texts";
import { ServiceRecord } from "@/utils/terminal";
import { TerminalMode } from "@/utils/terminal-types";
import { Button } from "@/components/ui/buttons";
import { Dot } from "@/components/ui/feedback";

interface TerminalHeaderProps {
  displayCwd: string;
  mode: TerminalMode;
  interactiveOnline: boolean;
  activeService: ServiceRecord | null;
  error: string | null;
  commandsOpen: boolean;
  canClear: boolean;
  onModeChange: (mode: TerminalMode) => void;
  onToggleCommands: () => void;
  onClear: () => void;
  onStop: () => void;
}

export default function TerminalHeader({
  displayCwd,
  mode,
  interactiveOnline,
  activeService,
  error,
  commandsOpen,
  canClear,
  onModeChange,
  onToggleCommands,
  onClear,
  onStop,
}: TerminalHeaderProps) {
  return (
    <div className="px-3 py-2 bg-terminal-panel border-b border-terminal-border flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <span className="text-xs font-mono text-terminal-muted truncate">
          terminal — {displayCwd}
        </span>
        <div className="flex items-center gap-1 rounded-lg border border-terminal-border p-0.5 shrink-0">
          <Button
            onClick={() => onModeChange("commands")}
            theme="terminal"
            variant="ghost"
            active={mode === "commands"}
            size="xs"
          >
            {TEXT.terminal.modeCommands}
          </Button>
          <Button
            onClick={() => onModeChange("interactive")}
            theme="terminal"
            variant="ghost"
            active={mode === "interactive"}
            size="xs"
          >
            {TEXT.terminal.modeInteractive}
          </Button>
        </div>
      </div>

      {mode === "interactive" ? (
        <span
          className={`flex items-center gap-1.5 text-[11px] font-mono shrink-0 ${
            interactiveOnline ? "text-terminal-green" : "text-terminal-muted"
          }`}
        >
          <Dot tone={interactiveOnline ? "success" : "muted"} pulse={interactiveOnline} />
          {interactiveOnline
            ? TEXT.terminal.interactiveConnected
            : TEXT.terminal.interactiveDisconnected}
        </span>
      ) : (
        <div className="flex items-center gap-3 shrink-0">
          <span
            className={`flex items-center gap-1.5 text-[11px] font-mono ${
              activeService ? "text-terminal-green" : "text-terminal-muted"
            }`}
          >
            <Dot
              tone={activeService ? "success" : "muted"}
              pulse={!!activeService}
            />
            {activeService
              ? TEXT.terminal.runningStatus
              : TEXT.terminal.readyStatus}
          </span>
          {error && (
            <span className="text-[11px] text-terminal-red truncate max-w-55">
              {error}
            </span>
          )}
          <Button
            onClick={onToggleCommands}
            disabled={!!activeService}
            theme="terminal"
            variant="ghost"
            active={commandsOpen}
            size="xs"
            className="text-xs"
          >
            ★ {TEXT.terminal.savedTitle}
          </Button>
          <Button
            onClick={onClear}
            disabled={!canClear}
            theme="terminal"
            variant="ghost"
            size="xs"
            className="text-xs"
          >
            limpiar
          </Button>
          {activeService && (
            <Button
              onClick={onStop}
              theme="terminal"
              variant="dangerGhost"
              size="xs"
              className="text-xs font-medium"
            >
              detener
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
