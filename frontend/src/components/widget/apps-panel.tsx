"use client";

import Image from "next/image";
import { useMemo, useState, type FormEvent } from "react";
import {
  APP_LIMITS,
  createAppId,
  HomelabApp,
  normalizeAppUrl,
  readStoredApps,
  writeStoredApps,
} from "@/config/apps";
import { TEXT } from "@/config/texts";
import { AppCheckResult, appIconUrl } from "@/utils/api";
import { useAppMonitor } from "@/hooks/use-app-monitor";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { Input } from "@/components/ui/inputs";
import { Dialog } from "@/components/ui/overlays";
import { Dot, DotTone, EmptyState } from "@/components/ui/feedback";

type AppFilter = "all" | "online" | "offline";

function AppIcon({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-strong">
        <Icon name="apps" />
      </span>
    );
  }

  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary-soft text-primary-strong">
      <Image
        src={appIconUrl(url)}
        alt=""
        width={40}
        height={40}
        unoptimized
        className="h-full w-full object-contain"
        onError={() => setFailed(true)}
      />
    </span>
  );
}

function statusTone(result?: AppCheckResult): DotTone {
  if (!result) return "muted";
  return result.online ? "success" : "danger";
}

function formatCheckedAt(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function AppsPanel() {
  const [apps, setApps] = useState<HomelabApp[]>(readStoredApps);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<AppFilter>("all");
  const { results, checking, error: checkError, reload } = useAppMonitor(apps);

  const updateApps = (next: HomelabApp[]) => {
    setApps(next);
    writeStoredApps(next);
  };

  const openAdd = () => {
    setName("");
    setUrl("");
    setError(
      apps.length >= APP_LIMITS.maxApps
        ? TEXT.apps.limitReached(APP_LIMITS.maxApps)
        : null
    );
    setAddOpen(true);
  };

  const closeAdd = () => {
    setAddOpen(false);
    setError(null);
  };

  const handleAdd = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (apps.length >= APP_LIMITS.maxApps) {
      setError(TEXT.apps.limitReached(APP_LIMITS.maxApps));
      return;
    }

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

  const counts = useMemo(() => {
    let online = 0;
    let offline = 0;
    for (const app of apps) {
      const result = results[app.url];
      if (!result) continue;
      if (result.online) online += 1;
      else offline += 1;
    }
    return { online, offline };
  }, [apps, results]);

  const filteredApps = useMemo(() => {
    if (filter === "all") return apps;
    return apps.filter((app) => {
      const result = results[app.url];
      if (!result) return false;
      return filter === "online" ? result.online : !result.online;
    });
  }, [apps, filter, results]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <div className="min-w-0">
          <h1 className="text-sm font-medium text-foreground">
            {TEXT.apps.title}
          </h1>
          <p className="mt-0.5 text-[11px] text-subtle">
            {TEXT.apps.count(apps.length)} · {TEXT.apps.autoRefresh}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="xs"
            disabled={checking || apps.length === 0}
            onClick={reload}
          >
            <Icon name="refresh" />{" "}
            <span className="max-[801px]:hidden">{TEXT.apps.check}</span>
          </Button>
          <Button variant="primary" size="xs" onClick={openAdd}>
            <Icon name="add" />{" "}
            <span className="max-[801px]:hidden">{TEXT.apps.add}</span>
          </Button>
        </div>
      </header>

      {apps.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 border-b border-border px-4 py-2 md:px-6">
          <Button
            variant="ghost"
            size="xs"
            active={filter === "all"}
            onClick={() => setFilter("all")}
          >
            {TEXT.apps.filters.all} ({apps.length})
          </Button>
          <Button
            variant="ghost"
            size="xs"
            active={filter === "online"}
            onClick={() => setFilter("online")}
          >
            {TEXT.apps.filters.online} ({counts.online})
          </Button>
          <Button
            variant="ghost"
            size="xs"
            active={filter === "offline"}
            onClick={() => setFilter("offline")}
          >
            {TEXT.apps.filters.offline} ({counts.offline})
          </Button>
        </div>
      )}

      <div className="flex-1 overflow-auto p-4 md:p-6">
        {checkError && (
          <div
            className="mb-4 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger"
            role="alert"
          >
            {checkError}
          </div>
        )}

        {apps.length === 0 ? (
          <EmptyState>
            {TEXT.apps.empty}
            <span className="mt-1 block text-xs">{TEXT.apps.emptyHint}</span>
          </EmptyState>
        ) : filteredApps.length === 0 ? (
          <EmptyState>{TEXT.apps.noFiltered}</EmptyState>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredApps.map((app) => {
              const result = results[app.url];
              const online = result?.online;
              const statusLabel = !result
                ? TEXT.apps.monitoring
                : online
                  ? TEXT.apps.online
                  : TEXT.apps.offline;
              const healthLabel = !result
                ? "—"
                : result.status !== null
                  ? `HTTP ${result.status}`
                  : TEXT.apps.noResponse;
              const responseLabel =
                result?.response_ms !== null && result?.response_ms !== undefined
                  ? `${result.response_ms} ms`
                  : "—";
              const checkedLabel = result
                ? formatCheckedAt(result.checked_at)
                : "—";
              const checkedTitle = result
                ? new Date(result.checked_at).toLocaleString("es-ES")
                : undefined;

              return (
                <article
                  key={app.id}
                  className="glass-item flex flex-col gap-3 rounded-xl border border-border bg-surface p-3 transition-colors hover:bg-surface-hover"
                >
                  <div className="flex items-start gap-3">
                    <AppIcon url={app.url} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Dot
                          tone={statusTone(result)}
                          pulse={!result && checking}
                        />
                        <h2
                          className="truncate text-sm font-medium text-foreground"
                          title={app.name}
                        >
                          {app.name}
                        </h2>
                      </div>
                      <p
                        className="mt-0.5 truncate text-[11px] text-subtle"
                        title={app.url}
                      >
                        {app.url}
                      </p>
                    </div>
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

                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border border-border-subtle bg-surface-muted px-2.5 py-2 text-[11px]">
                    <dt className="text-subtle">{TEXT.apps.status}</dt>
                    <dd
                      className={
                        !result
                          ? "text-muted"
                          : online
                            ? "text-terminal-green"
                            : "text-danger"
                      }
                    >
                      {statusLabel}
                    </dd>
                    <dt className="text-subtle">{TEXT.apps.health}</dt>
                    <dd
                      className="truncate font-mono text-foreground"
                      title={result?.error ?? healthLabel}
                    >
                      {healthLabel}
                    </dd>
                    <dt className="text-subtle">{TEXT.apps.responseTime}</dt>
                    <dd className="text-foreground">{responseLabel}</dd>
                    <dt className="text-subtle">{TEXT.apps.lastCheck}</dt>
                    <dd className="text-foreground" title={checkedTitle}>
                      {checkedLabel}
                    </dd>
                  </dl>

                  <a
                    href={app.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary-solid px-3 py-1.5 text-[11px] font-medium text-primary-foreground transition-colors hover:bg-primary-solid-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <Icon name="open" /> {TEXT.apps.open}
                  </a>
                </article>
              );
            })}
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
