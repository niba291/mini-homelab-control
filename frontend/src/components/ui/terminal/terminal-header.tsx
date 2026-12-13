"use client";

import { TEXT } from "@/config/texts";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { Dot } from "@/components/ui/feedback";

interface TerminalHeaderProps {
  displayCwd: string;
  online: boolean;
  commandsOpen: boolean;
  onToggleCommands: () => void;
  onClear: () => void;
  onStop: () => void;
}

export default function TerminalHeader({
  displayCwd,
  online,
  commandsOpen,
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
        <span
          className={`flex items-center gap-1.5 text-[11px] font-mono shrink-0 ${
            online ? "text-terminal-green" : "text-terminal-muted"
          }`}
        >
          <Dot tone={online ? "success" : "muted"} pulse={online} />
          {online
            ? TEXT.terminal.interactiveConnected
            : TEXT.terminal.interactiveDisconnected}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Button
          onClick={onToggleCommands}
          theme="terminal"
          variant="ghost"
          active={commandsOpen}
          size="xs"
          className="text-xs"
        >
          <Icon name="saved" /> <span className="max-[801px]:hidden">{TEXT.terminal.savedTitle}</span>
        </Button>
        <Button
          onClick={onClear}
          theme="terminal"
          variant="ghost"
          size="xs"
          className="text-xs"
        >
          <Icon name="clear" /> <span className="max-[801px]:hidden">{TEXT.terminal.clear}</span>
        </Button>
        <Button
          onClick={onStop}
          theme="terminal"
          variant="dangerGhost"
          size="xs"
          className="text-xs font-medium"
        >
          <Icon name="stop" /> <span className="max-[801px]:hidden">{TEXT.terminal.stop}</span>
        </Button>
      </div>
    </div>
  );
}
