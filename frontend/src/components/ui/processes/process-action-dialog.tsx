"use client";

import { ProcessInfo } from "@/utils/api";
import { TEXT } from "@/config/texts";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { Dialog } from "@/components/ui/overlays";

export type ProcessAction = "stop" | "kill";

interface ProcessActionDialogProps {
  process: ProcessInfo | null;
  busy: ProcessAction | null;
  error: string | null;
  onAction: (action: ProcessAction) => void;
  onCancel: () => void;
}

export default function ProcessActionDialog({
  process,
  busy,
  error,
  onAction,
  onCancel,
}: ProcessActionDialogProps) {
  return (
    <Dialog
      open={!!process}
      title={
        process
          ? TEXT.processes.deleteTitle(process.name, process.pid)
          : ""
      }
      onClose={onCancel}
      closeOnEscape
      error={error}
      actions={
        <>
          <Button
            variant="secondary"
            size="sm"
            disabled={!!busy}
            onClick={onCancel}
          >
            <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">{TEXT.common.cancel}</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!!busy}
            onClick={() => onAction("stop")}
          >
            <Icon name="stop" /> <span className="max-[801px]:hidden">{busy === "stop"
              ? TEXT.processes.actions.stopping
              : TEXT.processes.actions.stop}</span>
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={!!busy}
            onClick={() => onAction("kill")}
          >
            <Icon name="kill" /> <span className="max-[801px]:hidden">{busy === "kill"
              ? TEXT.processes.actions.killing
              : TEXT.processes.actions.kill}</span>
          </Button>
        </>
      }
    >
      {process && (
        <>
          <p className="text-sm text-muted">
            {TEXT.processes.deleteWarning}
          </p>
          <dl className="mt-3 space-y-1 rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs">
            <div className="flex gap-2">
              <dt className="w-16 shrink-0 text-subtle">
                {TEXT.processes.columns.pid}
              </dt>
              <dd className="font-mono text-foreground">{process.pid}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-16 shrink-0 text-subtle">
                {TEXT.processes.columns.command}
              </dt>
              <dd
                className="min-w-0 truncate font-mono text-muted"
                title={process.cmdline}
              >
                {process.cmdline}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-danger">
            {TEXT.processes.deleteCritical}
          </p>
          <p className="mt-1 text-[11px] text-subtle">
            {TEXT.processes.deleteHint}
          </p>
        </>
      )}
    </Dialog>
  );
}
