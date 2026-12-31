"use client";

import { useMemo, useState } from "react";
import { FileEntry } from "@/utils/api";
import { readRecentItems, RecentItem } from "@/config/recent";
import { TEXT } from "@/config/texts";
import { ICON_COLORS } from "@/config/icons";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { EmptyState } from "@/components/ui/feedback";

type RecentSort = "recent" | "top";

interface RecentPanelProps {
  onOpenFolder: (path: string) => void;
  onOpenFile: (entry: FileEntry) => void;
}

function formatVisitDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function RecentPanel({
  onOpenFolder,
  onOpenFile,
}: RecentPanelProps) {
  const [items] = useState<RecentItem[]>(readRecentItems);
  const [sort, setSort] = useState<RecentSort>("recent");

  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) =>
      sort === "top"
        ? b.visits - a.visits || b.lastVisited - a.lastVisited
        : b.lastVisited - a.lastVisited
    );
  }, [items, sort]);

  const openItem = (item: RecentItem) => {
    if (item.kind === "folder") {
      onOpenFolder(item.path);
      return;
    }

    onOpenFile({
      name: item.name,
      path: item.path,
      is_dir: false,
      size: 0,
      modified: null,
      thumbnail_type: null,
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <div className="min-w-0">
          <h1 className="text-sm font-medium text-foreground">
            {TEXT.recent.title}
          </h1>
          <p className="mt-0.5 text-[11px] text-subtle">
            {TEXT.recent.count(items.length)}
          </p>
        </div>
        <div className="ml-auto flex gap-1">
          <Button
            variant="ghost"
            size="xs"
            active={sort === "recent"}
            onClick={() => setSort("recent")}
          >
            {TEXT.recent.sortRecent}
          </Button>
          <Button
            variant="ghost"
            size="xs"
            active={sort === "top"}
            onClick={() => setSort("top")}
          >
            {TEXT.recent.sortTop}
          </Button>
        </div>
      </header>

      <div className="flex-1 overflow-auto p-4 md:p-6">
        {sortedItems.length === 0 ? (
          <EmptyState>
            {TEXT.recent.empty}
            <span className="mt-1 block text-xs">
              {TEXT.recent.emptyHint}
            </span>
          </EmptyState>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sortedItems.map((item) => {
              const label =
                item.kind === "folder" && item.path === "/"
                  ? TEXT.sidebar.drive
                  : item.name;

              return (
                <button
                  key={`${item.kind}:${item.path}`}
                  type="button"
                  onClick={() => openItem(item)}
                  className="glass-item flex w-full items-center gap-3 rounded-xl border border-border bg-surface p-3 text-left transition-colors hover:bg-surface-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-strong">
                    <Icon
                      name={item.kind === "folder" ? "folder" : "file"}
                      className={
                        item.kind === "folder"
                          ? ICON_COLORS.folder
                          : ICON_COLORS.file
                      }
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {label}
                      </span>
                      <span className="shrink-0 rounded-full border border-border-control bg-surface-muted px-2 py-0.5 text-[10px] text-muted-strong">
                        {TEXT.recent.visits(item.visits)}
                      </span>
                    </span>
                    <span
                      className="mt-0.5 block truncate text-[11px] text-subtle"
                      title={item.path}
                    >
                      {item.path}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-subtle">
                      {TEXT.recent.lastVisit(
                        formatVisitDate(item.lastVisited)
                      )}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
