"use client";

import { useState } from "react";
import { FileEntry } from "@/utils/api";
import {
  FavoriteItem,
  readFavoriteItems,
  removeFavorite,
} from "@/config/favorites";
import { TEXT } from "@/config/texts";
import { ICON_COLORS } from "@/config/icons";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { EmptyState } from "@/components/ui/feedback";

interface FavoritesPanelProps {
  onOpenFolder: (path: string) => void;
  onOpenFile: (entry: FileEntry) => void;
}

export default function FavoritesPanel({
  onOpenFolder,
  onOpenFile,
}: FavoritesPanelProps) {
  const [items, setItems] = useState<FavoriteItem[]>(readFavoriteItems);

  const openItem = (item: FavoriteItem) => {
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

  const handleRemove = (path: string) => {
    removeFavorite(path);
    setItems(readFavoriteItems());
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <div className="min-w-0">
          <h1 className="text-sm font-medium text-foreground">
            {TEXT.favorites.title}
          </h1>
          <p className="mt-0.5 text-[11px] text-subtle">
            {TEXT.favorites.count(items.length)}
          </p>
        </div>
      </header>

      <div className="flex-1 overflow-auto p-4 md:p-6">
        {items.length === 0 ? (
          <EmptyState>
            {TEXT.favorites.empty}
            <span className="mt-1 block text-xs">
              {TEXT.favorites.emptyHint}
            </span>
          </EmptyState>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const label =
                item.kind === "folder" && item.path === "/"
                  ? TEXT.sidebar.drive
                  : item.name;

              return (
                <div
                  key={`${item.kind}:${item.path}`}
                  className="glass-item relative flex items-center rounded-xl border border-border bg-surface transition-colors hover:bg-surface-hover focus-within:ring-2 focus-within:ring-primary/40"
                >
                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-3 text-left focus:outline-none"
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
                      <span className="block truncate text-sm font-medium text-foreground">
                        {label}
                      </span>
                      <span
                        className="mt-0.5 block truncate text-[11px] text-subtle"
                        title={item.path}
                      >
                        {item.path}
                      </span>
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="mr-2 shrink-0"
                    aria-label={TEXT.action.unfavorite}
                    title={TEXT.action.unfavorite}
                    onClick={() => handleRemove(item.path)}
                  >
                    <Icon
                      name="favorite"
                      className={ICON_COLORS.favorite}
                    />
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
