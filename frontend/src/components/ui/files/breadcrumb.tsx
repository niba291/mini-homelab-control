"use client";

import { useState } from "react";
import { FileEntry } from "@/utils/api";
import { TEXT } from "@/config/texts";
import { cn } from "@/utils/cn";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { ICON_COLORS } from "@/config/icons";
import { getDragEntries } from "@/utils/drag";

interface BreadcrumbItem {
  name: string;
  path: string;
}

interface BreadcrumbProps {
  items: BreadcrumbItem[];
  onSelect: (path: string) => void;
  onDropOnPath?: (entries: FileEntry[], path: string) => void;
}

export default function Breadcrumb({
  items,
  onSelect,
  onDropOnPath,
}: BreadcrumbProps) {
  const [dropPath, setDropPath] = useState<string | null>(null);

  const handleDragOver = (e: React.DragEvent, path: string) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setDropPath(path);
  };

  const handleDragLeave = () => {
    setDropPath(null);
  };

  const handleDrop = (e: React.DragEvent, path: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDropPath(null);

    const entries = getDragEntries(e.dataTransfer);
    if (entries.length === 0) return;
    onDropOnPath?.(entries, path);
  };

  const dropClasses = (path: string) =>
    dropPath === path
      ? "ring-2 ring-primary bg-primary-soft"
      : "";

  return (
    <div className="flex items-stretch gap-0.5 overflow-x-auto no-scrollbar text-sm">
      <div
        onDragOver={(e) => handleDragOver(e, "/")}
        onDragLeave={handleDragLeave}
        onDrop={(e) => handleDrop(e, "/")}
        className={cn(
          "flex shrink-0 items-center rounded-full",
          dropClasses("/")
        )}
      >
        <Button
          variant="ghost"
          size="none"
          pill
          onClick={() => onSelect("/")}
          className="h-full gap-1.5 px-3 py-2 text-sm text-muted hover:bg-surface-pressed hover:text-muted"
        >
          <span className="text-[11px]"><Icon name="home" className={ICON_COLORS.home} /></span>
          <span className="font-medium">{TEXT.sidebar.drive}</span>
        </Button>
      </div>

      {items.map((item, i) => {
        const isLast = i === items.length - 1;
        return (
          <div
            key={item.path}
            onDragOver={(e) => handleDragOver(e, item.path)}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, item.path)}
            className={cn(
              "flex shrink-0 items-center gap-0.5 rounded-full",
              dropClasses(item.path)
            )}
          >
            <span className="text-border-strong text-xs">/</span>
            {isLast ? (
              <span className="max-w-60 truncate px-3 py-2 font-medium text-foreground">
                {item.name}
              </span>
            ) : (
              <Button
                variant="ghost"
                size="none"
                pill
                onClick={() => onSelect(item.path)}
                className="max-w-50 h-full truncate px-3 py-2 text-sm font-normal text-muted hover:bg-surface-pressed hover:text-muted"
              >
                {item.name}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
