"use client";

import { useCallback } from "react";
import {
  listPm2Processes,
  Pm2ProcessesResponse,
  pm2Action,
  ServiceAction,
} from "@/utils/api";
import { TEXT } from "@/config/texts";
import { usePolledResource } from "@/hooks/use-polled-resource";

const REFRESH_INTERVAL_MS = 10_000;
const EMPTY: Pm2ProcessesResponse = { processes: [] };

export function usePm2() {
  const { data, loading, error, reload } = usePolledResource(
    listPm2Processes,
    EMPTY,
    REFRESH_INTERVAL_MS,
    TEXT.pm2.errors.load
  );

  const runAction = useCallback(
    async (id: number, action: ServiceAction) => {
      await pm2Action(id, action);
      await reload(true);
    },
    [reload]
  );

  return { processes: data.processes, loading, error, reload, runAction };
}
