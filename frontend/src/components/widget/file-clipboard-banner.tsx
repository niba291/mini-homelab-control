"use client";

import { useState } from "react";
import { FileEntry } from "@/utils/api";
import { getDragEntries } from "@/utils/drag";
import { TEXT } from "@/config/texts";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { cn } from "@/utils/cn";

interface FileClipboardBannerProps {
  entries: FileEntry[];
  upLabel?: string;
  onMoveUp?: (entries: FileEntry[]) => void;
  onPaste: () => void;
  onCancel: () => void;
}

export default function FileClipboardBanner({
  entries,
  upLabel,
  onMoveUp,
  onPaste,
  onCancel,
}: FileClipboardBannerProps) {
  const [isDropTarget, setIsDropTarget] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    if (!onMoveUp) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setIsDropTarget(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    const next = e.relatedTarget as Node | null;
    if (!next || !e.currentTarget.contains(next)) setIsDropTarget(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!onMoveUp) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDropTarget(false);
    const dragged = getDragEntries(e.dataTransfer);
    if (dragged.length > 0) onMoveUp(dragged);
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "flex items-center justify-between gap-3 px-6 py-2 bg-primary-soft border-b border-primary-border text-xs text-primary-strong",
        isDropTarget && "ring-2 ring-inset ring-primary"
      )}
    >
      <span className="truncate">
        {isDropTarget && upLabel ? (
          TEXT.files.dropToUp(upLabel)
        ) : entries.length === 1 ? (
          <>
            <Icon name="cut" /> <strong>{entries[0].name}</strong> {TEXT.files.cutPaste}
          </>
        ) : (
          <><Icon name="cut" /> {TEXT.files.cutPasteMany(entries.length)}</>
        )}
      </span>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="primary" size="xs" onClick={onPaste}>
          <Icon name="paste" /> {TEXT.action.paste}
        </Button>
        <Button
          variant="primaryLink"
          size="none"
          onClick={onCancel}
          className="shrink-0"
        >
          <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">{TEXT.common.cancel}</span>
        </Button>
      </div>
    </div>
  );
}
