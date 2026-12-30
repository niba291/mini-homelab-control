"use client";

import { useState } from "react";
import { TEXT } from "@/config/texts";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import ProcessesPanel from "@/components/widget/processes-panel";
import CronPanel from "@/components/widget/cron-panel";
import Pm2Panel from "@/components/widget/pm2-panel";
import DockerPanel from "@/components/widget/docker-panel";

type AdminModule = "processes" | "cron" | "pm2" | "docker";

const MODULES: { value: AdminModule; label: string }[] = [
  { value: "processes", label: TEXT.processes.title },
  { value: "cron", label: TEXT.cron.title },
  { value: "pm2", label: TEXT.pm2.title },
  { value: "docker", label: TEXT.docker.title },
];

export default function AdminPanel() {
  const [module, setModule] = useState<AdminModule>("processes");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 md:px-6">
        <span className="flex items-center gap-2 pr-1 text-sm font-medium text-foreground">
          <Icon name="admin" className="text-sky-500" />
          <span className="max-sm:hidden">{TEXT.admin.title}</span>
        </span>
        <div
          role="tablist"
          aria-label={TEXT.admin.title}
          className="flex gap-1 overflow-x-auto"
        >
          {MODULES.map((item) => {
            const active = module === item.value;
            return (
              <Button
                key={item.value}
                variant="ghost"
                size="sm"
                active={active}
                role="tab"
                aria-selected={active}
                onClick={() => setModule(item.value)}
              >
                {item.label}
              </Button>
            );
          })}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {module === "processes" ? (
          <ProcessesPanel />
        ) : module === "cron" ? (
          <CronPanel />
        ) : module === "pm2" ? (
          <Pm2Panel />
        ) : (
          <DockerPanel />
        )}
      </div>
    </div>
  );
}
