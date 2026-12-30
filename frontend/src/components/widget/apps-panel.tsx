"use client";

import { useState, type FormEvent } from "react";
import {
  APP_LIMITS,
  createAppId,
  HomelabApp,
  normalizeAppUrl,
  readStoredApps,
  writeStoredApps,
} from "@/config/apps";
import { TEXT } from "@/config/texts";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { Input } from "@/components/ui/inputs";
import { Dialog } from "@/components/ui/overlays";
import { EmptyState } from "@/components/ui/feedback";

export default function AppsPanel() {
  const [apps, setApps] = useState<HomelabApp[]>(readStoredApps);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  const updateApps = (next: HomelabApp[]) => {
    setApps(next);
    writeStoredApps(next);
  };

  const openAdd = () => {
    setName("");
    setUrl("");
    setError(null);
    setAddOpen(true);
  };

  const closeAdd = () => {
    setAddOpen(false);
    setError(null);
  };

  const handleAdd = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const trimmedName = name.trim();
    const normalizedUrl = normalizeAppUrl(url);

    if (!trimmedName) {
      setError(TEXT.apps.nameRequired);
      return;
    }

    if (!normalizedUrl) {
      setError(TEXT.apps.invalidUrl);
      return;
    }

    updateApps([
      ...apps,
      {
        id: createAppId(),
        name: trimmedName.slice(0, APP_LIMITS.maxName),
        url: normalizedUrl,
      },
    ]);
    closeAdd();
  };

  const removeApp = (id: string) => {
    updateApps(apps.filter((app) => app.id !== id));
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <div className="min-w-0">
          <h1 className="text-sm font-medium text-foreground">
            {TEXT.apps.title}
          </h1>
          <p className="mt-0.5 text-[11px] text-subtle">
            {TEXT.apps.count(apps.length)}
          </p>
        </div>
        <Button
          variant="primary"
          size="xs"
          className="ml-auto"
          onClick={openAdd}
        >
          <Icon name="add" />{" "}
          <span className="max-[801px]:hidden">{TEXT.apps.add}</span>
        </Button>
      </header>

      <div className="flex-1 overflow-auto p-4 md:p-6">
        {apps.length === 0 ? (
          <EmptyState>
            {TEXT.apps.empty}
            <span className="mt-1 block text-xs">{TEXT.apps.emptyHint}</span>
          </EmptyState>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {apps.map((app) => (
              <div
                key={app.id}
                className="glass-item flex items-center gap-2 rounded-xl border border-border bg-surface p-3 transition-colors hover:bg-surface-hover"
              >
                <a
                  href={app.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-strong">
                    <Icon name="apps" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {app.name}
                    </span>
                    <span
                      className="block truncate text-[11px] text-subtle"
                      title={app.url}
                    >
                      {app.url}
                    </span>
                  </span>
                </a>
                <Button
                  variant="dangerGhost"
                  size="icon-sm"
                  title={TEXT.apps.remove}
                  aria-label={`${TEXT.apps.remove} ${app.name}`}
                  onClick={() => removeApp(app.id)}
                >
                  <Icon name="delete" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog
        open={addOpen}
        title={TEXT.apps.addTitle}
        titleId="app-add-title"
        onClose={closeAdd}
        closeOnEscape
        error={error}
        onSubmit={handleAdd}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={closeAdd}>
              <Icon name="close" className="rotate-45" />{" "}
              <span className="max-[801px]:hidden">{TEXT.common.cancel}</span>
            </Button>
            <Button type="submit" variant="primary" size="sm">
              <Icon name="add" />{" "}
              <span className="max-[801px]:hidden">{TEXT.common.create}</span>
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <label
              className="block text-sm text-muted-strong"
              htmlFor="app-name"
            >
              {TEXT.apps.name}
            </label>
            <Input
              id="app-name"
              value={name}
              maxLength={APP_LIMITS.maxName}
              onChange={(event) => setName(event.target.value)}
              placeholder={TEXT.apps.namePlaceholder}
              autoFocus
            />
          </div>
          <div className="space-y-1">
            <label
              className="block text-sm text-muted-strong"
              htmlFor="app-url"
            >
              {TEXT.apps.url}
            </label>
            <Input
              id="app-url"
              value={url}
              maxLength={APP_LIMITS.maxUrl}
              onChange={(event) => setUrl(event.target.value)}
              placeholder={TEXT.apps.urlPlaceholder}
            />
          </div>
        </div>
      </Dialog>
    </div>
  );
}
