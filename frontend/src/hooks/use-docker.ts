"use client";

import { useCallback } from "react";
import {
  dockerAction,
  DockerContainersResponse,
  listDockerContainers,
  ServiceAction,
} from "@/utils/api";
import { TEXT } from "@/config/texts";
import { usePolledResource } from "@/hooks/use-polled-resource";

const REFRESH_INTERVAL_MS = 10_000;
const EMPTY: DockerContainersResponse = { containers: [] };

export function useDocker() {
  const { data, loading, error, reload } = usePolledResource(
    listDockerContainers,
    EMPTY,
    REFRESH_INTERVAL_MS,
    TEXT.docker.errors.load
  );

  const runAction = useCallback(
    async (id: string, action: ServiceAction) => {
      await dockerAction(id, action);
      await reload(true);
    },
    [reload]
  );

  return { containers: data.containers, loading, error, reload, runAction };
}
