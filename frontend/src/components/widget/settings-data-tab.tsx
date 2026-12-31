"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { TEXT } from "@/config/texts";
import {
  applyWebConfig,
  downloadWebConfig,
  parseWebConfig,
} from "@/config/transfer";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import SectionLabel from "@/components/ui/section-label";

const MAX_CONFIG_FILE_BYTES = 2 * 1024 * 1024;

export default function SettingsDataTab() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleExport = () => {
    setMessage(null);
    setError(null);

    try {
      downloadWebConfig();
      setMessage(TEXT.settings.transfer.exported);
    } catch {
      setError(TEXT.settings.transfer.exportError);
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setMessage(null);
    setError(null);

    if (file.size > MAX_CONFIG_FILE_BYTES) {
      setError(TEXT.settings.transfer.tooLarge);
      return;
    }

    try {
      const snapshot = parseWebConfig(await file.text());
      if (!snapshot) {
        setError(TEXT.settings.transfer.invalid);
        return;
      }

      applyWebConfig(snapshot);
      window.location.reload();
    } catch {
      setError(TEXT.settings.transfer.importError);
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border p-4">
        <SectionLabel>{TEXT.settings.transfer.title}</SectionLabel>
        <p className="mt-1 text-xs text-muted">
          {TEXT.settings.transfer.hint}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={handleExport}>
            <Icon name="download" /> {TEXT.settings.transfer.export}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => inputRef.current?.click()}
          >
            <Icon name="upload" /> {TEXT.settings.transfer.import}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => void handleImportFile(event)}
          />
        </div>
        {message && (
          <p className="mt-3 text-xs text-primary-strong" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="mt-3 text-xs text-danger" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="rounded-xl border border-border p-4">
        <p className="text-xs text-muted">{TEXT.settings.transfer.includes}</p>
      </section>
    </div>
  );
}
