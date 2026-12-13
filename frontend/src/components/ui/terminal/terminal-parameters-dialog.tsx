"use client";

import { FormEvent } from "react";
import { TEXT } from "@/config/texts";
import { ParameterizingCommand } from "@/hooks/use-saved-commands";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { Dialog } from "@/components/ui/overlays";
import { FormField } from "@/components/ui/inputs";
import { Input } from "@/components/ui/inputs";

interface TerminalParametersDialogProps {
  parameterizing: ParameterizingCommand | null;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onValueChange: (name: string, value: string) => void;
}

export default function TerminalParametersDialog({
  parameterizing,
  onClose,
  onSubmit,
  onValueChange,
}: TerminalParametersDialogProps) {
  return (
    <Dialog
      open={!!parameterizing}
      tone="terminal"
      title={
        parameterizing?.action === "run"
          ? TEXT.terminal.run
          : TEXT.terminal.useCommand
      }
      titleId="saved-command-parameters-title"
      titleClassName="mb-1"
      overlayClassName="z-60"
      onClose={onClose}
      closeOnEscape
      onSubmit={onSubmit}
      actions={
        <>
          <Button theme="terminal" variant="ghost" size="xs" onClick={onClose}>
            <Icon name="close" className="rotate-45" /> <span className="max-[801px]:hidden">Cancelar</span>
          </Button>
          <Button type="submit" theme="terminal" variant="primary" size="xs">
            {parameterizing?.action === "run" ? (
              <Icon name="play" />
            ) : (
              <Icon name="use" />
            )}{" "}
            <span className="max-[801px]:hidden">
              {parameterizing?.action === "run"
                ? TEXT.terminal.run
                : TEXT.terminal.useCommand}
            </span>
          </Button>
        </>
      }
    >
      {parameterizing && (
        <>
          <p className="mb-3 text-[11px] text-terminal-muted">
            {parameterizing.item.name}
          </p>
          <div className="space-y-3">
            {parameterizing.variables.map((name, index) => (
              <FormField key={name} label={name} tone="terminal">
                <Input
                  theme="terminal"
                  className="mt-1"
                  autoFocus={index === 0}
                  required
                  value={parameterizing.values[name]}
                  onChange={(event) => onValueChange(name, event.target.value)}
                  placeholder={`Valor para ${name}`}
                />
              </FormField>
            ))}
          </div>
        </>
      )}
    </Dialog>
  );
}
