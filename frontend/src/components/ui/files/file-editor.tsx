"use client";

import { useCallback, useEffect, useState } from "react";
import { downloadFile, FileEntry, getFileContent, saveFileContent } from "@/utils/api";
import {
  formatBytes,
  formatDate,
  getMediaVersion,
  isEditableFile,
} from "@/utils/media";
import { TEXT } from "@/config/texts";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { ICON_COLORS } from "@/config/icons";
import { Dialog } from "@/components/ui/overlays";
import { ErrorState } from "@/components/ui/feedback";
import { Textarea } from "@/components/ui/inputs";
import { ViewerPanel } from "@/components/ui/overlays";

interface FileEditorProps {
  entry: Pick<FileEntry, "name" | "path" | "size" | "modified">;
  onClose: () => void;
}

export default function FileEditor({ entry, onClose }: FileEditorProps) {
  const [content, setContent] = useState("");
  const [originalContent, setOriginalContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [etag, setEtag] = useState<string | null>(null);
  const [metadataOpen, setMetadataOpen] = useState(false);
  const extension = entry.name.includes(".")
    ? entry.name.split(".").pop()?.toUpperCase() ?? ""
    : TEXT.editor.unknownFormat;

  const metadataDialog = (
    <Dialog
      open={metadataOpen}
      title={TEXT.editor.fileInformation}
      onClose={() => setMetadataOpen(false)}
      closeOnEscape
      actions={
        <Button
          variant="primary"
          size="sm"
          onClick={() => setMetadataOpen(false)}
        >
          <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">{TEXT.common.close}</span>
        </Button>
      }
    >
      <dl className="space-y-3 text-sm">
        <div>
          <dt className="text-xs text-muted">{TEXT.editor.fileName}</dt>
          <dd className="break-all text-foreground">{entry.name}</dd>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <dt className="text-xs text-muted">{TEXT.editor.fileFormat}</dt>
            <dd className="text-foreground">{extension}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{TEXT.label.size}</dt>
            <dd className="text-foreground">{formatBytes(entry.size)}</dd>
          </div>
        </div>
        <div>
          <dt className="text-xs text-muted">{TEXT.label.modified}</dt>
          <dd className="text-foreground">{formatDate(entry.modified)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{TEXT.editor.fileLocation}</dt>
          <dd className="break-all font-mono text-xs text-foreground">
            {entry.path}
          </dd>
        </div>
      </dl>
    </Dialog>
  );

  const version = getMediaVersion(entry);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (!isEditableFile(entry.name)) {
        throw new Error(TEXT.editor.binaryFile);
      }
      const { content: text, etag: loadedEtag } = await getFileContent(
        entry.path,
        version
      );
      setContent(text);
      setOriginalContent(text);
      setEtag(loadedEtag);
    } catch (err) {
      setError(err instanceof Error ? err.message : TEXT.editor.readError);
    } finally {
      setLoading(false);
    }
  }, [entry.path, entry.name, version]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const newEtag = await saveFileContent(entry.path, content, true, etag);
      if (newEtag) setEtag(newEtag);
      setOriginalContent(content);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : TEXT.editor.saveError);
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = async () => {
    setContent(originalContent);
    setSaveError(null);
  };

  const isDirty = content !== originalContent;

  if (error) {
    return (
      <>
        <ViewerPanel
          title={entry.name}
          path={entry.path}
          actions={
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setMetadataOpen(true)}
                aria-label={TEXT.editor.fileInformation}
                title={TEXT.editor.fileInformation}
              >
                <Icon name="info" />
              </Button>
              <Button variant="ghost" size="xs" onClick={onClose}>
                <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">{TEXT.common.close}</span>
              </Button>
            </div>
          }
          bodyClassName="overflow-y-auto"
        >
          <ErrorState message={error} onRetry={load} />
        </ViewerPanel>
        {metadataDialog}
      </>
    );
  }

  return (
    <>
      <ViewerPanel
        title={entry.name}
        path={entry.path}
        icon={<Icon name="document" className={ICON_COLORS.document} />}
        bodyClassName="overflow-hidden"
        actions={
          <div className="flex items-center gap-2">
            {saveError && (
              <span className="text-xs text-danger" role="alert">
                {saveError}
              </span>
            )}
            {saved && (
              <span className="text-xs text-success">
                {TEXT.common.saved}
              </span>
            )}
            {!isDirty && !saved && (
              <span className="text-xs text-muted">
                {TEXT.common.noChanges}
              </span>
            )}
            <Button
              variant="ghost"
              size="xs"
              onClick={handleDiscard}
              disabled={!isDirty || saving}
            >
              <Icon name="reset" /> <span className="max-[801px]:hidden">{TEXT.common.discard}</span>
            </Button>
            <Button
              variant="primary"
              size="xs"
              disabled={!isDirty || saving}
              onClick={handleSave}
            >
              <Icon name="save" /> <span className="max-[801px]:hidden">{saving ? TEXT.common.saving : TEXT.common.save}</span>
            </Button>
            <Button
              variant="link"
              size="xs"
              className="ml-2"
              onClick={() => downloadFile(entry.path, entry.name)}
            >
              <Icon name="download" /> <span className="max-[801px]:hidden">{TEXT.common.download}</span>
            </Button>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setMetadataOpen(true)}
              aria-label={TEXT.editor.fileInformation}
              title={TEXT.editor.fileInformation}
            >
              <Icon name="info" />
            </Button>
            <Button variant="ghost" size="xs" onClick={onClose}>
              <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">{TEXT.common.close}</span>
            </Button>
          </div>
        }
      >
        {loading ? (
          <div className="flex h-full items-center justify-center text-muted">
            Cargando…
          </div>
        ) : (
          <Textarea
            variant="editor"
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              setSaveError(null);
            }}
            spellCheck={false}
          />
        )}
      </ViewerPanel>
      {metadataDialog}
    </>
  );
}
