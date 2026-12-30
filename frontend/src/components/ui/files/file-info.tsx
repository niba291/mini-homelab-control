"use client";

import { useEffect, useState } from "react";
import { FileInfo, getFileInfo } from "@/utils/api";
import { TEXT } from "@/config/texts";
import { formatBytes, formatDate } from "@/utils/media";
import { cn } from "@/utils/cn";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";

interface FileInfoDetailsProps {
  path: string;
  className?: string;
}

export default function FileInfoDetails({
  path,
  className,
}: FileInfoDetailsProps) {
  const [info, setInfo] = useState<FileInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setInfo(null);
    getFileInfo(path)
      .then((data) => {
        if (!cancelled) setInfo(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : TEXT.error.fileInfo);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  if (loading) {
    return (
      <p className={cn("text-sm text-muted", className)}>
        {TEXT.label.loading}
      </p>
    );
  }

  if (error) {
    return (
      <p className={cn("text-sm text-danger", className)} role="alert">
        {error}
      </p>
    );
  }

  if (!info) return null;

  const rows = [
    { label: TEXT.label.name, value: info.name },
    {
      label: TEXT.label.type,
      value: info.is_dir ? TEXT.label.folder : TEXT.label.file,
    },
    { label: TEXT.label.mimeType, value: info.mime_type },
    { label: TEXT.label.extension, value: info.extension ?? "—" },
    { label: TEXT.label.size, value: info.is_dir ? "—" : formatBytes(info.size) },
    { label: TEXT.label.path, value: info.path },
    { label: TEXT.label.realPath, value: info.real_path },
    { label: TEXT.label.modified, value: formatDate(info.modified) },
    { label: TEXT.label.created, value: formatDate(info.created) },
    { label: TEXT.label.accessed, value: formatDate(info.accessed) },
  ];

  return (
    <dl className={cn("space-y-3 text-sm", className)}>
      {rows.map((row) => (
        <div key={row.label}>
          <dt className="text-xs text-muted">{row.label}</dt>
          <dd className="break-all text-foreground">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface FileInfoViewerProps {
  path: string;
  open: boolean;
  onClose: () => void;
}

export function FileInfoViewer({ path, open, onClose }: FileInfoViewerProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      <aside className="hidden md:flex w-80 shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-muted px-4 py-3">
          <span className="text-sm font-medium text-foreground">
            {TEXT.editor.fileInformation}
          </span>
          <Button
            variant="ghost"
            size="xs"
            onClick={onClose}
            aria-label={TEXT.common.close}
            title={TEXT.common.close}
          >
            <Icon name="close" className="rotate-45" />
          </Button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          <FileInfoDetails path={path} />
        </div>
      </aside>

      <div className="fixed inset-0 z-[60] flex items-end md:hidden">
        <div
          className="absolute inset-0 bg-overlay backdrop-blur-sm animate-[sheet-fade-in_0.2s_ease-out]"
          onClick={onClose}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={TEXT.editor.fileInformation}
          className="relative z-10 flex max-h-[75vh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-border bg-surface shadow-2xl animate-[sheet-slide-up_0.25s_ease-out]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-muted px-4 py-3">
            <span className="text-sm font-medium text-foreground">
              {TEXT.editor.fileInformation}
            </span>
            <Button
              variant="ghost"
              size="xs"
              onClick={onClose}
              aria-label={TEXT.common.close}
              title={TEXT.common.close}
            >
              <Icon name="close" className="rotate-45" />
            </Button>
          </div>
          <div className="overflow-y-auto p-4">
            <FileInfoDetails path={path} />
          </div>
        </div>
      </div>
    </>
  );
}
