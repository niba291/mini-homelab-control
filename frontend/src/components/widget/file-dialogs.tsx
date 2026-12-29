"use client";

import {
  ChangeEvent,
  FormEvent,
  RefObject,
} from "react";
import { FileEntry, FileInfo } from "@/utils/api";
import { TEXT } from "@/config/texts";
import { formatBytes, formatDate } from "@/utils/media";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { Dialog } from "@/components/ui/overlays";
import { Input } from "@/components/ui/inputs";

interface NameDialogProps {
  open: boolean;
  title: string;
  placeholder?: string;
  name: string;
  error: string | null;
  inputRef: RefObject<HTMLInputElement | null>;
  onNameChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}

export function NameDialog({
  open,
  title,
  placeholder,
  name,
  error,
  inputRef,
  onNameChange,
  onSubmit,
  onCancel,
}: NameDialogProps) {
  return (
    <Dialog
      open={open}
      title={title}
      onSubmit={onSubmit}
      error={error}
      actions={
        <>
          <Button variant="ghost" size="md" pill onClick={onCancel}>
            <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">{TEXT.button.cancel}</span>
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            pill
            disabled={!name.trim()}
          >
            <Icon name="add" /> <span className="max-[801px]:hidden">{TEXT.button.create}</span>
          </Button>
        </>
      }
    >
      <Input
        ref={inputRef}
        autoFocus
        value={name}
        onChange={(event) => onNameChange(event.target.value)}
        placeholder={placeholder}
      />
    </Dialog>
  );
}

interface UploadDialogProps {
  open: boolean;
  error: string | null;
  files: File[];
  inputRef: RefObject<HTMLInputElement | null>;
  onFilesChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

export function UploadDialog({
  open,
  error,
  files,
  inputRef,
  onFilesChange,
  onSubmit,
  onCancel,
}: UploadDialogProps) {
  return (
    <Dialog
      open={open}
      title={TEXT.modal.uploadFile}
      error={error}
      actions={
        <>
          <Button variant="ghost" size="md" pill onClick={onCancel}>
            <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">{TEXT.button.cancel}</span>
          </Button>
          <Button
            variant="primary"
            size="md"
            pill
            onClick={onSubmit}
            disabled={files.length === 0}
          >
            <Icon name="upload" /> <span className="max-[801px]:hidden">{TEXT.button.upload}</span>
          </Button>
        </>
      }
    >
      <Input
        ref={inputRef}
        variant="file"
        type="file"
        multiple
        onChange={onFilesChange}
      />
      {files.length > 0 && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-muted truncate">
            <Icon name="document" />{" "}
            {files.length === 1
              ? `${files[0].name} (${formatBytes(files[0].size)})`
              : TEXT.message.filesSelected(files.length)}
          </p>
        </div>
      )}
    </Dialog>
  );
}

interface RenameDialogProps {
  entry: FileEntry | null;
  name: string;
  error: string | null;
  inputRef: RefObject<HTMLInputElement | null>;
  onNameChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}

export function RenameDialog({
  entry,
  name,
  error,
  inputRef,
  onNameChange,
  onSubmit,
  onCancel,
}: RenameDialogProps) {
  return (
    <Dialog
      open={!!entry}
      title={TEXT.modal.rename}
      onSubmit={onSubmit}
      error={error}
      actions={
        <>
          <Button variant="ghost" size="md" pill onClick={onCancel}>
            <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">{TEXT.button.cancel}</span>
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            pill
            disabled={!name.trim()}
          >
            <Icon name="rename" /> <span className="max-[801px]:hidden">{TEXT.button.rename}</span>
          </Button>
        </>
      }
    >
      <Input
        ref={inputRef}
        autoFocus
        value={name}
        onChange={(event) => onNameChange(event.target.value)}
      />
    </Dialog>
  );
}

interface InfoDialogProps {
  open: boolean;
  entry: FileEntry | null;
  info: FileInfo | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
}

export function InfoDialog({
  open,
  entry,
  info,
  loading,
  error,
  onClose,
}: InfoDialogProps) {
  const rows: { label: string; value: string }[] = info
    ? [
        { label: TEXT.label.name, value: info.name },
        {
          label: TEXT.label.type,
          value: info.is_dir ? TEXT.label.folder : TEXT.label.file,
        },
        { label: TEXT.label.mimeType, value: info.mime_type },
        { label: TEXT.label.extension, value: info.extension ?? "—" },
        {
          label: TEXT.label.size,
          value: info.is_dir ? "—" : formatBytes(info.size),
        },
        { label: TEXT.label.path, value: info.path },
        { label: TEXT.label.realPath, value: info.real_path },
        { label: TEXT.label.modified, value: formatDate(info.modified) },
        { label: TEXT.label.created, value: formatDate(info.created) },
        { label: TEXT.label.accessed, value: formatDate(info.accessed) },
      ]
    : [];

  return (
    <Dialog
      open={open}
      title={TEXT.modal.info}
      error={error}
      onClose={onClose}
      actions={
        <Button variant="ghost" size="md" pill onClick={onClose}>
          <Icon name="close" className="rotate-45" />{" "}
          <span className="max-[801px]:hidden">{TEXT.button.cancel}</span>
        </Button>
      }
    >
      {loading ? (
        <p className="text-sm text-muted">{TEXT.label.loading}</p>
      ) : info ? (
        <dl className="space-y-2 text-sm">
          {rows.map((row) => (
            <div key={row.label} className="flex gap-3">
              <dt className="w-28 shrink-0 text-muted">{row.label}</dt>
              <dd className="min-w-0 flex-1 break-words">{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        entry && <p className="text-sm text-muted">{entry.name}</p>
      )}
    </Dialog>
  );
}

interface DeleteDialogProps {
  entries: FileEntry[] | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function DeleteDialog({
  entries,
  onConfirm,
  onCancel,
}: DeleteDialogProps) {
  const title = !entries || entries.length === 0
    ? ""
    : entries.length === 1
      ? TEXT.modal.confirmDelete(entries[0].name)
      : TEXT.modal.confirmDeleteMany(entries.length);

  return (
    <Dialog
      open={!!entries && entries.length > 0}
      title={title}
      titleClassName="mb-2"
      actions={
        <>
          <Button variant="ghost" size="md" pill onClick={onCancel}>
            <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">{TEXT.button.cancel}</span>
          </Button>
          <Button variant="danger" size="md" pill onClick={onConfirm}>
            <Icon name="delete" /> <span className="max-[801px]:hidden">{TEXT.button.delete}</span>
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">{TEXT.message.cannotUndo}</p>
    </Dialog>
  );
}
