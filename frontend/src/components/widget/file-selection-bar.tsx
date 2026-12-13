"use client";

import { TEXT } from "@/config/texts";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";

interface FileSelectionBarProps {
  count: number;
  onCut: () => void;
  onDelete: () => void;
  onClear: () => void;
}

export default function FileSelectionBar({
  count,
  onCut,
  onDelete,
  onClear,
}: FileSelectionBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-primary-border bg-primary-soft px-3 py-2 text-xs text-primary-strong md:px-6">
      <span className="font-medium" aria-live="polite">
        {TEXT.files.selectionCount(count)}
      </span>
      <span className="hidden text-muted-strong sm:inline">
        {TEXT.files.selectionHint}
      </span>
      <div className="ml-auto flex items-center gap-1">
        <Button variant="ghost" size="xs" onClick={onCut}>
          <Icon name="cut" /> <span className="max-[801px]:hidden">{TEXT.action.cut}</span>
        </Button>
        <Button variant="dangerGhost" size="xs" onClick={onDelete}>
          <Icon name="delete" /> <span className="max-[801px]:hidden">{TEXT.button.delete}</span>
        </Button>
        <Button variant="ghost" size="xs" onClick={onClear}>
          <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">{TEXT.common.cancel}</span>
        </Button>
      </div>
    </div>
  );
}
