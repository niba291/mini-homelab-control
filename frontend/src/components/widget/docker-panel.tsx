"use client";

import { useState } from "react";
import { DockerContainer, ServiceAction } from "@/utils/api";
import { TEXT } from "@/config/texts";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { Dot, DotTone, EmptyState, ErrorState } from "@/components/ui/feedback";
import { useDocker } from "@/hooks/use-docker";

function stateTone(state: string): DotTone {
  if (state === "running") return "success";
  if (state === "restarting" || state === "paused") return "warning";
  if (state === "dead") return "danger";
  return "muted";
}

export default function DockerPanel() {
  const { containers, loading, error, reload, runAction } = useDocker();
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleAction = async (
    container: DockerContainer,
    action: ServiceAction
  ) => {
    setBusy(`${container.id}:${action}`);
    setActionError(null);

    try {
      await runAction(container.id, action);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : TEXT.docker.errors.action
      );
    } finally {
      setBusy(null);
    }
  };

  const summary =
    loading && containers.length === 0
      ? TEXT.docker.loading
      : `${TEXT.docker.count(containers.length)} · ${TEXT.docker.autoRefresh}`;
  const banner = actionError ?? error;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <div className="min-w-0">
          <h1 className="text-sm font-medium text-foreground">
            {TEXT.docker.title}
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
          <span className="max-[801px]:hidden">{TEXT.docker.refresh}</span>
        </Button>
      </header>

      {error && containers.length === 0 ? (
        <ErrorState message={error} onRetry={() => void reload()} />
      ) : loading && containers.length === 0 ? (
        <EmptyState>{TEXT.docker.loading}</EmptyState>
      ) : containers.length === 0 ? (
        <EmptyState>
          {TEXT.docker.empty}
          <span className="mt-1 block text-xs">{TEXT.docker.emptyHint}</span>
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
          {containers.map((container) => (
            <article
              key={container.id}
              className="glass-item flex flex-wrap items-start gap-3 border-b border-border-subtle px-4 py-3 transition-colors hover:bg-surface-hover md:px-6"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Dot tone={stateTone(container.state)} />
                  <p
                    className="truncate text-sm font-medium text-foreground"
                    title={container.name}
                  >
                    {container.name}
                  </p>
                  <span className="shrink-0 rounded-full border border-border-control bg-surface-muted px-2 py-0.5 text-[10px] text-muted-strong">
                    {container.state}
                  </span>
                  <span
                    className="font-mono text-[10px] text-subtle"
                    title={container.id}
                  >
                    {container.id.slice(0, 12)}
                  </span>
                </div>
                <p
                  className="mt-1 truncate text-[11px] text-muted"
                  title={container.image}
                >
                  {container.image}
                  {container.ports ? ` · ${container.ports}` : ""}
                </p>
                <p
                  className="mt-0.5 truncate text-[11px] text-subtle"
                  title={container.status}
                >
                  {container.status}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="xs"
                  disabled={busy !== null || container.state === "running"}
                  onClick={() => void handleAction(container, "start")}
                >
                  <Icon name="play" />{" "}
                  <span className="max-[801px]:hidden">
                    {TEXT.docker.actions.start}
                  </span>
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  disabled={
                    busy !== null ||
                    (container.state !== "running" &&
                      container.state !== "paused" &&
                      container.state !== "restarting")
                  }
                  onClick={() => void handleAction(container, "stop")}
                >
                  <Icon name="stop" />{" "}
                  <span className="max-[801px]:hidden">
                    {TEXT.docker.actions.stop}
                  </span>
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  disabled={busy !== null}
                  onClick={() => void handleAction(container, "restart")}
                >
                  <Icon name="loop" />{" "}
                  <span className="max-[801px]:hidden">
                    {TEXT.docker.actions.restart}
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
