"use client";

import { FileEntry } from "@/utils/api";
import { TEXT } from "@/config/texts";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";

interface FileClipboardBannerProps {
  entries: FileEntry[];
  onPaste: () => void;
  onCancel: () => void;
}

export default function FileClipboardBanner({
  entries,
  onPaste,
  onCancel,
}: FileClipboardBannerProps) {
  return (
    <div className="flex items-center justify-between gap-3 px-6 py-2 bg-primary-soft border-b border-primary-border text-xs text-primary-strong">
      <span className="truncate">
        {entries.length === 1 ? (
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
