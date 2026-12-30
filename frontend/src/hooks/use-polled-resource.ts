"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function usePolledResource<T>(
  load: () => Promise<T>,
  initial: T,
  intervalMs: number,
  errorMessage: string
) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  const errorRef = useRef(errorMessage);
  const requestIdRef = useRef(0);
  const manualInFlightRef = useRef(0);

  useEffect(() => {
    loadRef.current = load;
    errorRef.current = errorMessage;
  }, [load, errorMessage]);

  const reload = useCallback(async (background = false) => {
    const requestId = ++requestIdRef.current;
    manualInFlightRef.current += 1;
    if (!background) setLoading(true);

    try {
      const result = await loadRef.current();
      if (requestId !== requestIdRef.current) return;
      setData(result);
      setError(null);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : errorRef.current);
    } finally {
      manualInFlightRef.current -= 1;
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    let inFlight = false;
    const refresh = async () => {
      if (inFlight || manualInFlightRef.current > 0) return;
      inFlight = true;
      const requestId = ++requestIdRef.current;
      try {
        const result = await loadRef.current();
        if (!active || requestId !== requestIdRef.current) return;
        setData(result);
        setError(null);
      } catch (err) {
        if (active && requestId === requestIdRef.current) {
          setError(err instanceof Error ? err.message : errorRef.current);
        }
      } finally {
        inFlight = false;
        if (active && requestId === requestIdRef.current) setLoading(false);
      }
    };

    void refresh();
    const interval = window.setInterval(
      () => void refresh(),
      intervalMs
    );

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [intervalMs]);

  return { data, loading, error, reload };
}
