"use client";

import { downloadFile, FileEntry } from "@/utils/api";
import { TEXT } from "@/config/texts";
import { isFavorite, toggleFavorite } from "@/config/favorites";
import { ContextMenu, MenuItem } from "@/components/ui/overlays";
import { ContextMenuState } from "@/hooks/use-context-menu";

interface FileContextMenuProps {
  menu: ContextMenuState<FileEntry> | null;
  clipboard: FileEntry[] | null;
  selectedEntries: FileEntry[];
  onCut: (entries: FileEntry[]) => void;
  onInfo: (entry: FileEntry) => void;
  onRename: (entry: FileEntry) => void;
  onDelete: (entries: FileEntry[]) => void;
  onPaste: () => void;
  onNewFolder: () => void;
  onNewDocument: () => void;
  onUploadFile: () => void;
  onUploadFolder: () => void;
  onClose: () => void;
}

export default function FileContextMenu({
  menu,
  clipboard,
  selectedEntries,
  onCut,
  onInfo,
  onRename,
  onDelete,
  onPaste,
  onNewFolder,
  onNewDocument,
  onUploadFile,
  onUploadFolder,
  onClose,
}: FileContextMenuProps) {
  if (!menu) return null;

  const entry = menu.entry;
  const targets = entry
    ? selectedEntries.length > 1 &&
      selectedEntries.some((item) => item.path === entry.path)
      ? selectedEntries
      : [entry]
    : [];
  const multiple = targets.length > 1;
  const favorite = entry ? isFavorite(entry.path) : false;

  const items: MenuItem[] = entry
    ? [
        ...(!entry.is_dir && !multiple
          ? [
              {
                label: TEXT.action.download,
                icon: "download" as const,
                onClick: () => downloadFile(entry.path, entry.name),
              },
            ]
          : []),
        ...(!multiple
          ? [
              {
                label: favorite
                  ? TEXT.action.unfavorite
                  : TEXT.action.favorite,
                icon: "favorite" as const,
                onClick: () =>
                  toggleFavorite(
                    entry.path,
                    entry.name,
                    entry.is_dir ? "folder" : "file"
                  ),
              },
              {
                label: TEXT.action.info,
                icon: "info" as const,
                onClick: () => onInfo(entry),
              },
            ]
          : []),
        {
          label: multiple
            ? TEXT.action.cutMany(targets.length)
            : TEXT.action.cut,
          icon: "cut",
          onClick: () => onCut(targets),
        },
        ...(!multiple
          ? [
              {
                label: TEXT.action.rename,
                icon: "rename" as const,
                onClick: () => onRename(entry),
              },
            ]
          : []),
        {
          label: multiple
            ? TEXT.action.deleteMany(targets.length)
            : TEXT.action.delete,
          icon: "delete",
          danger: true,
          onClick: () => onDelete(targets),
        },
      ]
    : [
        ...(clipboard && clipboard.length > 0
          ? [
              {
                label:
                  clipboard.length === 1
                    ? TEXT.files.pasteName(clipboard[0].name)
                    : TEXT.files.pasteCount(clipboard.length),
                icon: "paste" as const,
                onClick: onPaste,
              },
            ]
          : []),
        {
          label: TEXT.action.newFolder,
          icon: "folder",
          onClick: onNewFolder,
        },
        {
          label: TEXT.action.newDocument,
          icon: "document",
          onClick: onNewDocument,
        },
        {
          label: TEXT.action.uploadFile,
          icon: "upload",
          onClick: onUploadFile,
        },
        {
          label: TEXT.action.uploadFolder,
          icon: "folder",
          onClick: onUploadFolder,
        },
      ];

  return (
    <ContextMenu
      x={menu.x}
      y={menu.y}
      items={items}
      onClose={onClose}
    />
  );
}
