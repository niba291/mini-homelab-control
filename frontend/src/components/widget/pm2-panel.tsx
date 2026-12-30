"use client";

import { useState } from "react";
import { Pm2Process, ServiceAction } from "@/utils/api";
import { TEXT } from "@/config/texts";
import { formatBytes } from "@/utils/media";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { Dot, DotTone, EmptyState, ErrorState } from "@/components/ui/feedback";
import { usePm2 } from "@/hooks/use-pm2";

function statusTone(status: string): DotTone {
  if (status === "online") return "success";
  if (status === "errored") return "danger";
  if (status === "launching" || status === "stopping") return "warning";
  return "muted";
}

export default function Pm2Panel() {
  const { processes, loading, error, reload, runAction } = usePm2();
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleAction = async (process: Pm2Process, action: ServiceAction) => {
    setBusy(`${process.id}:${action}`);
    setActionError(null);

    try {
      await runAction(process.id, action);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : TEXT.pm2.errors.action
      );
    } finally {
      setBusy(null);
    }
  };

  const summary =
    loading && processes.length === 0
      ? TEXT.pm2.loading
      : `${TEXT.pm2.count(processes.length)} · ${TEXT.pm2.autoRefresh}`;
  const banner = actionError ?? error;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <div className="min-w-0">
          <h1 className="text-sm font-medium text-foreground">
            {TEXT.pm2.title}
          </h1>
          <p className="mt-0.5 text-[11px] text-subtle">{summary}</p>
        </div>
        <Button
          variant="secondary"
          size="xs"
          className="ml-auto"
          disabled={loading}
          onClick={() => void reload()}
        >
          <Icon name="refresh" />{" "}
          <span className="max-[801px]:hidden">{TEXT.pm2.refresh}</span>
        </Button>
      </header>

      {error && processes.length === 0 ? (
        <ErrorState message={error} onRetry={() => void reload()} />
      ) : loading && processes.length === 0 ? (
        <EmptyState>{TEXT.pm2.loading}</EmptyState>
      ) : processes.length === 0 ? (
        <EmptyState>
          {TEXT.pm2.empty}
          <span className="mt-1 block text-xs">{TEXT.pm2.emptyHint}</span>
        </EmptyState>
      ) : (
        <div className="flex-1 overflow-auto">
          {banner && (
            <div
              className="border-b border-danger-border bg-danger-soft px-4 py-2 text-xs text-danger md:px-6"
              role="alert"
            >
              {banner}
            </div>
          )}
          {processes.map((process) => (
            <article
              key={process.id}
              className="glass-item flex flex-wrap items-start gap-3 border-b border-border-subtle px-4 py-3 transition-colors hover:bg-surface-hover md:px-6"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Dot tone={statusTone(process.status)} />
                  <p
                    className="truncate text-sm font-medium text-foreground"
                    title={process.name}
                  >
                    {process.name}
                  </p>
                  <span className="shrink-0 rounded-full border border-border-control bg-surface-muted px-2 py-0.5 text-[10px] text-muted-strong">
                    {process.status}
                  </span>
                  <span className="font-mono text-[10px] text-subtle">
                    #{process.id}
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-muted">
                  PID {process.pid} · CPU {process.cpu_percent.toFixed(1)}% ·{" "}
                  {formatBytes(process.memory_bytes)} ·{" "}
                  {TEXT.pm2.restarts(process.restarts)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="xs"
                  disabled={busy !== null || process.status === "online"}
                  onClick={() => void handleAction(process, "start")}
                >
                  <Icon name="play" />{" "}
                  <span className="max-[801px]:hidden">
                    {TEXT.pm2.actions.start}
                  </span>
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  disabled={busy !== null || process.status !== "online"}
                  onClick={() => void handleAction(process, "stop")}
                >
                  <Icon name="stop" />{" "}
                  <span className="max-[801px]:hidden">
                    {TEXT.pm2.actions.stop}
                  </span>
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  disabled={busy !== null}
                  onClick={() => void handleAction(process, "restart")}
                >
                  <Icon name="loop" />{" "}
                  <span className="max-[801px]:hidden">
                    {TEXT.pm2.actions.restart}
                  </span>
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
