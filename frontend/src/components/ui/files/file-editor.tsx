"use client";

import { useCallback, useEffect, useState } from "react";
import { downloadFile, FileEntry, getFileContent, saveFileContent } from "@/utils/api";
import { getMediaVersion, isEditableFile } from "@/utils/media";
import { TEXT } from "@/config/texts";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { ICON_COLORS } from "@/config/icons";
import { ErrorState } from "@/components/ui/feedback";
import CodeEditor from "@/components/ui/files/code-editor";
import { ViewerPanel } from "@/components/ui/overlays";

interface FileEditorProps {
  entry: Pick<FileEntry, "name" | "path" | "size" | "modified">;
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
  infoOpen: boolean;
  onToggleInfo: () => void;
}

export default function FileEditor({
  entry,
  onClose,
  onDirtyChange,
  infoOpen,
  onToggleInfo,
}: FileEditorProps) {
  const [content, setContent] = useState("");
  const [originalContent, setOriginalContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [etag, setEtag] = useState<string | null>(null);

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

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => onDirtyChange(false);
  }, [onDirtyChange]);

  const infoButton = (
    <Button
      variant="ghost"
      size="xs"
      onClick={onToggleInfo}
      active={infoOpen}
      aria-pressed={infoOpen}
      aria-label={TEXT.editor.fileInformation}
      title={TEXT.editor.fileInformation}
    >
      <Icon name="info" />
    </Button>
  );

  if (error) {
    return (
      <ViewerPanel
        title={entry.name}
        path={entry.path}
        actions={
          <div className="flex items-center gap-2">
            {infoButton}
            <Button variant="ghost" size="xs" onClick={onClose}>
              <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">{TEXT.common.close}</span>
            </Button>
          </div>
        }
        bodyClassName="overflow-y-auto"
      >
        <ErrorState message={error} onRetry={load} />
      </ViewerPanel>
    );
  }

  return (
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
          {infoButton}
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
        <CodeEditor
          value={content}
          filename={entry.name}
          onChange={(next) => {
            setContent(next);
            setSaveError(null);
          }}
        />
      )}
    </ViewerPanel>
  );
}
