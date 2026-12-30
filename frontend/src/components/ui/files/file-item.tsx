"use client";

import { memo, useState } from "react";
import { FileEntry } from "@/utils/api";
import { formatBytes, formatDate } from "@/utils/media";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { MediaThumbnail } from "@/components/ui/media";
import { cn } from "@/utils/cn";
import { getDragEntries, setDragEntries } from "@/utils/drag";

interface FileItemProps {
  entry: FileEntry;
  onOpen?: (entry: FileEntry) => void;
  onClickEntry?: (entry: FileEntry, event: React.MouseEvent) => void;
  onRequestMenu?: (entry: FileEntry, x: number, y: number) => void;
  onDropEntries?: (entries: FileEntry[], target: FileEntry) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  isCut?: boolean;
  isSelected?: boolean;
  selectionMode?: boolean;
  getSelectedEntries?: () => FileEntry[];
  viewMode?: "list" | "grid";
}

function FileItem({
  entry,
  onOpen,
  onClickEntry,
  onRequestMenu,
  onDropEntries,
  onDragStart,
  onDragEnd,
  isCut = false,
  isSelected = false,
  selectionMode = false,
  getSelectedEntries,
  viewMode = "list",
}: FileItemProps) {
  const isDir = entry.is_dir;
  const [isDragging, setIsDragging] = useState(false);
  const [dragCount, setDragCount] = useState(1);
  const [isDropTarget, setIsDropTarget] = useState(false);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onClickEntry?.(entry, e);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (!selectionMode) return;
    e.stopPropagation();
    onOpen?.(entry);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onRequestMenu?.(entry, e.clientX, e.clientY);
  };

  const handleMenuButton = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    onRequestMenu?.(entry, rect.left, rect.bottom + 4);
  };

  const handleDragStart = (e: React.DragEvent) => {
    const selected = isSelected && getSelectedEntries ? getSelectedEntries() : [];
    const entries = selected.length > 0 ? selected : [entry];
    setDragEntries(e.dataTransfer, entries);
    setDragCount(entries.length);
    if (entries.length > 1) {
      onDragStart?.();
      const source = e.currentTarget as HTMLElement;
      const rect = source.getBoundingClientRect();
      const ghost = source.cloneNode(true) as HTMLElement;
      ghost.style.position = "fixed";
      ghost.style.top = "-1000px";
      ghost.style.left = "-1000px";
      ghost.style.width = `${rect.width}px`;
      ghost.style.contentVisibility = "visible";
      ghost.style.opacity = "0.85";
      const badge = document.createElement("span");
      badge.textContent = String(entries.length);
      badge.style.cssText =
        "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:30;display:inline-flex;align-items:center;justify-content:center;min-width:1.75rem;height:1.75rem;padding:0 0.5rem;border-radius:9999px;background:var(--primary-solid,#2563eb);color:var(--primary-foreground,#fff);font-size:0.75rem;font-weight:700;box-shadow:0 2px 6px rgba(0,0,0,0.3);";
      ghost.appendChild(badge);
      document.body.appendChild(ghost);
      e.dataTransfer.setDragImage(
        ghost,
        e.clientX - rect.left,
        e.clientY - rect.top
      );
      window.setTimeout(() => ghost.remove(), 0);
    }
    setIsDragging(true);
  };

  const handleDragEnd = () => {
    setIsDragging(false);
    setDragCount(1);
    setIsDropTarget(false);
    onDragEnd?.();
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!isDir) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setIsDropTarget(true);
  };

  const handleDragLeave = () => {
    if (isDir) setIsDropTarget(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!isDir) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDropTarget(false);

    const entries = getDragEntries(e.dataTransfer).filter(
      (source) => source.path !== entry.path
    );
    if (entries.length === 0) return;
    onDropEntries?.(entries, entry);
  };

  return (
    <div
      draggable={!selectionMode || isSelected}
      data-file-path={entry.path}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      data-selected={isSelected ? "true" : undefined}
      className={cn(
        "glass-item",
        viewMode === "list"
          ? "relative grid grid-cols-[1fr_40px] md:grid-cols-[1fr_110px_190px_40px] gap-3 md:gap-4 px-4 py-2.5 items-center border-b border-border-subtle hover:bg-surface-hover cursor-pointer transition-colors group"
          : "relative flex min-w-0 flex-col gap-2 rounded-md border border-border-subtle p-2.5 hover:bg-surface-hover cursor-pointer transition-colors group",
        isSelected &&
          (viewMode === "list"
            ? "bg-primary-soft"
            : "bg-primary-soft ring-2 ring-inset ring-primary-border"),
        (isDragging || isCut) && "opacity-50",
        isDropTarget && "ring-2 ring-inset ring-primary bg-primary-soft"
      )}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContextMenu}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onOpen?.(entry);
        }
      }}
      style={{
        contentVisibility: "auto",
        containIntrinsicSize:
          viewMode === "list" ? "auto 60px" : "auto 200px",
      }}
      role="button"
      tabIndex={0}
      aria-label={entry.name}
      aria-pressed={selectionMode ? isSelected : undefined}
    >
      {isDragging && dragCount > 1 && (
        <span className="pointer-events-none absolute left-1/2 top-1/2 z-30 inline-flex min-w-7 items-center justify-center rounded-full bg-primary-solid px-2 py-1 text-xs font-bold text-primary-foreground shadow-lg -translate-x-1/2 -translate-y-1/2">
          {dragCount}
        </span>
      )}
      {viewMode === "list" ? (
        <>
          <div className="flex min-w-0 items-center gap-3">
            <MediaThumbnail entry={entry} />
            <div className="min-w-0 flex-1">
              <span className="block truncate text-sm text-foreground">
                {entry.name}
              </span>
              <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-muted md:hidden">
                <span className="shrink-0">
                  {isDir ? "—" : formatBytes(entry.size)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{formatDate(entry.modified)}</span>
              </span>
            </div>
          </div>

          <span className="hidden truncate text-xs text-muted md:block">
            {isDir ? "—" : formatBytes(entry.size)}
          </span>

          <span className="hidden truncate text-xs text-muted md:block">
            {formatDate(entry.modified)}
          </span>
        </>
      ) : (
        <>
          <MediaThumbnail entry={entry} size="grid" />
          <div className="flex min-w-0 items-start justify-between gap-2">
            <span className="line-clamp-2 min-w-0 text-sm text-foreground">
              {entry.name}
            </span>
            <span className="shrink-0 text-[11px] text-muted">
              {isDir ? "" : formatBytes(entry.size)}
            </span>
          </div>
          <span className="truncate text-[11px] text-muted">
            {formatDate(entry.modified)}
          </span>
        </>
      )}

      <div
        className={cn(
          "z-10 flex justify-center",
          viewMode === "grid" && "absolute right-2 top-2"
        )}
      >
        <Button
          onClick={handleMenuButton}
          variant="ghost"
          size="icon-sm"
          aria-label="Más acciones"
        >
          <span className="text-sm leading-none"><Icon name="more" /></span>
        </Button>
      </div>
    </div>
  );
}

export default memo(FileItem);
