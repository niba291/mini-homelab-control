"use client";

import "@xterm/xterm/css/xterm.css";
import { useEffect, type RefObject } from "react";
import { TEXT } from "@/config/texts";
import {
  InteractiveTerminalHandle,
  InteractiveTerminalStatus,
  useInteractiveTerminal,
} from "@/hooks/use-interactive-terminal";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";

interface TerminalInteractiveProps {
  cwd?: string;
  active: boolean;
  apiRef?: RefObject<InteractiveTerminalHandle | null>;
  onStatusChange?: (status: InteractiveTerminalStatus) => void;
}

const KEYS: Array<{ label: string; data: string }> = [
  { label: "Esc", data: "\x1b" },
  { label: "Tab", data: "\t" },
  { label: "Ctrl+C", data: "\x03" },
  { label: "Ctrl+D", data: "\x04" },
  { label: "Ctrl+Z", data: "\x1a" },
  { label: "Ctrl+L", data: "\x0c" },
  { label: "↑", data: "\x1b[A" },
  { label: "↓", data: "\x1b[B" },
  { label: "→", data: "\x1b[C" },
  { label: "←", data: "\x1b[D" },
  { label: "/", data: "/" },
  { label: "-", data: "-" },
  { label: "|", data: "|" },
  { label: "~", data: "~" },
];

function statusText(status: InteractiveTerminalStatus, message: string | null) {
  if (message && (status === "closed" || status === "error")) return message;
  if (status === "connecting") return TEXT.terminal.interactiveConnecting;
  if (status === "error") return TEXT.terminal.interactiveError;
  return TEXT.terminal.interactiveClosed;
}

export default function TerminalInteractive({
  cwd,
  active,
  apiRef,
  onStatusChange,
}: TerminalInteractiveProps) {
  const {
    containerRef,
    status,
    message,
    reconnect,
    runCommand,
    interrupt,
    clearScreen,
    getSelection,
    sendKey,
    focus,
  } = useInteractiveTerminal({ cwd, active });

  useEffect(() => {
    onStatusChange?.(status);
  }, [onStatusChange, status]);

  useEffect(() => {
    if (!apiRef) return;
    apiRef.current = {
      runCommand,
      interrupt,
      clearScreen,
      getSelection,
      focus,
      reconnect,
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, runCommand, interrupt, clearScreen, getSelection, focus, reconnect]);

  return (
    <div className="flex flex-1 min-h-0 flex-col bg-terminal-bg">
      <div className="relative flex-1 min-h-0">
        <div
          ref={containerRef}
          className="absolute inset-0 px-2 py-1"
          onClick={focus}
        />

        {status !== "connected" && (
          <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 border-b border-terminal-border bg-terminal-panel px-3 py-1.5 text-[11px] font-mono text-terminal-muted">
            <span className="truncate" title={statusText(status, message)}>
              {statusText(status, message)}
            </span>
            <Button
              onClick={reconnect}
              theme="terminal"
              variant="secondary"
              size="xs"
              className="shrink-0"
            >
              <Icon name="refresh" /> <span className="max-[801px]:hidden">{TEXT.terminal.interactiveReconnect}</span>
            </Button>
          </div>
        )}
      </div>

      <div
        title={TEXT.terminal.interactiveHint}
        className="flex items-center gap-1 overflow-x-auto border-t border-terminal-border bg-terminal-panel px-2 py-1.5"
      >
        {KEYS.map((key) => (
          <Button
            key={key.label}
            onClick={() => sendKey(key.data)}
            theme="terminal"
            variant="ghost"
            size="xs"
            className="font-mono shrink-0"
          >
            {key.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
