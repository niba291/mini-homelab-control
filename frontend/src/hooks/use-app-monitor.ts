"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { HomelabApp } from "@/config/apps";
import { TEXT } from "@/config/texts";
import { AppCheckResult, checkApps } from "@/utils/api";

const REFRESH_INTERVAL_MS = 30_000;

export function useAppMonitor(apps: HomelabApp[]) {
  const urls = useMemo(() => apps.map((app) => app.url), [apps]);
  const [results, setResults] = useState<Record<string, AppCheckResult>>({});
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    let requestId = 0;

    const run = async () => {
      if (inFlight) return;
      if (urls.length === 0) {
        setResults({});
        setError(null);
        setChecking(false);
        return;
      }

      inFlight = true;
      const id = ++requestId;
      setChecking(true);

      try {
        const response = await checkApps(urls);
        if (!active || id !== requestId) return;
        const next: Record<string, AppCheckResult> = {};
        for (const result of response.results) {
          next[result.url] = result;
        }
        setResults(next);
        setError(null);
      } catch (err) {
        if (!active || id !== requestId) return;
        setError(err instanceof Error ? err.message : TEXT.apps.errors.check);
      } finally {
        inFlight = false;
        if (active && id === requestId) setChecking(false);
      }
    };

    void run();
    const interval = window.setInterval(() => void run(), REFRESH_INTERVAL_MS);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [urls, refreshToken]);

  const reload = useCallback(() => {
    setRefreshToken((token) => token + 1);
  }, []);

  return { results, checking, error, reload };
}
