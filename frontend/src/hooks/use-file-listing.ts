"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileEntry, FileSort, ListResponse, listFiles } from "@/utils/api";
import { filesWatchSocketUrl } from "@/utils/files-watch";
import { TEXT } from "@/config/texts";

export const FILE_PAGE_SIZE = 400;

const RELOAD_DEBOUNCE_MS = 250;

function uniqueEntries(entries: FileEntry[]) {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    if (seen.has(entry.path)) return false;
    seen.add(entry.path);
    return true;
  });
}

function loadErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : TEXT.files.errors.load;
}

export function useFileListing(path: string, sort: FileSort, query = "") {
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activePathRef = useRef(path);
  const sortRef = useRef(sort);
  const queryRef = useRef(query);
  const requestIdRef = useRef(0);
  const pageRef = useRef(1);
  const hasMoreRef = useRef(false);
  const loadingRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const reloadTimerRef = useRef<number | null>(null);
  const reloadResolversRef = useRef<(() => void)[]>([]);

  const applyPage = useCallback((data: ListResponse, append: boolean) => {
    pageRef.current = data.page;
    hasMoreRef.current = data.has_more;
    setHasMore(data.has_more);
    setTotal(data.total);
    setEntries((current) =>
      append ? uniqueEntries([...current, ...data.entries]) : data.entries
    );
  }, []);

  const loadFirstPage = useCallback(
    async (targetPath: string) => {
      const requestId = ++requestIdRef.current;
      const { field, direction } = sortRef.current;
      loadingRef.current = true;
      loadingMoreRef.current = false;
      pageRef.current = 1;
      hasMoreRef.current = false;
      setLoading(true);
      setLoadingMore(false);
      setError(null);

      try {
        const data = await listFiles(targetPath, {
          page: 1,
          pageSize: FILE_PAGE_SIZE,
          sort: field,
          order: direction,
          q: queryRef.current || undefined,
        });

        if (
          requestId !== requestIdRef.current ||
          activePathRef.current !== targetPath
        ) {
          return;
        }

        applyPage(data, false);
      } catch (err) {
        if (
          requestId !== requestIdRef.current ||
          activePathRef.current !== targetPath
        ) {
          return;
        }

        setEntries([]);
        setTotal(0);
        setHasMore(false);
        hasMoreRef.current = false;
        setError(loadErrorMessage(err));
      } finally {
        if (requestId === requestIdRef.current) {
          loadingRef.current = false;
          setLoading(false);
        }
      }
    },
    [applyPage]
  );

  const cancelPendingReload = useCallback(() => {
    if (reloadTimerRef.current !== null) {
      window.clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = null;
    }
    const resolvers = reloadResolversRef.current;
    reloadResolversRef.current = [];
    for (const resolve of resolvers) resolve();
  }, []);

  useEffect(() => {
    activePathRef.current = path;
    sortRef.current = sort;
    queryRef.current = query;
    requestIdRef.current += 1;
    pageRef.current = 1;
    hasMoreRef.current = false;
    loadingRef.current = false;
    loadingMoreRef.current = false;
    const timer = window.setTimeout(() => {
      setEntries([]);
      setTotal(0);
      setHasMore(false);
      setError(null);
      void loadFirstPage(path);
    }, 0);

    return () => {
      window.clearTimeout(timer);
      cancelPendingReload();
    };
  }, [path, sort, query, loadFirstPage, cancelPendingReload]);

  const loadMore = useCallback(() => {
    if (loadingRef.current || loadingMoreRef.current || !hasMoreRef.current) {
      return;
    }

    const targetPath = activePathRef.current;
    const nextPage = pageRef.current + 1;
    const { field, direction } = sortRef.current;
    const requestId = ++requestIdRef.current;

    loadingMoreRef.current = true;
    setLoadingMore(true);

    void (async () => {
      try {
        const data = await listFiles(targetPath, {
          page: nextPage,
          pageSize: FILE_PAGE_SIZE,
          sort: field,
          order: direction,
          q: queryRef.current || undefined,
        });

        if (
          requestId !== requestIdRef.current ||
          activePathRef.current !== targetPath
        ) {
          return;
        }

        applyPage(data, true);
      } catch (err) {
        if (
          requestId !== requestIdRef.current ||
          activePathRef.current !== targetPath
        ) {
          return;
        }

        setError(loadErrorMessage(err));
      } finally {
        if (requestId === requestIdRef.current) {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        }
      }
    })();
  }, [applyPage]);

  const reloadNow = useCallback(async () => {
    const targetPath = activePathRef.current;
    const { field, direction } = sortRef.current;
    const requestId = ++requestIdRef.current;

    loadingRef.current = true;
    loadingMoreRef.current = false;
    setLoading(true);
    setLoadingMore(false);
    setError(null);

    try {
      const data = await listFiles(targetPath, {
        page: 1,
        pageSize: FILE_PAGE_SIZE,
        sort: field,
        order: direction,
        q: queryRef.current || undefined,
      });

      if (
        requestId !== requestIdRef.current ||
        activePathRef.current !== targetPath
      ) {
        return;
      }

      applyPage(data, false);
    } catch (err) {
      if (
        requestId !== requestIdRef.current ||
        activePathRef.current !== targetPath
      ) {
        return;
      }

      setError(loadErrorMessage(err));
    } finally {
      if (requestId === requestIdRef.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, [applyPage]);

  const reload = useCallback(() => {
    return new Promise<void>((resolve) => {
      reloadResolversRef.current.push(resolve);
      if (reloadTimerRef.current !== null) return;

      reloadTimerRef.current = window.setTimeout(() => {
        reloadTimerRef.current = null;
        const resolvers = reloadResolversRef.current;
        reloadResolversRef.current = [];
        void reloadNow().finally(() => {
          for (const done of resolvers) done();
        });
      }, RELOAD_DEBOUNCE_MS);
    });
  }, [reloadNow]);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      socket = new WebSocket(filesWatchSocketUrl(path));
      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data)) as { type?: string };
          if (data.type === "change") void reload();
        } catch {
          return;
        }
      };
      socket.onclose = () => {
        socket = null;
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [path, reload]);

  return {
    entries,
    total,
    hasMore,
    loading,
    loadingMore,
    error,
    setError,
    reload,
    loadMore,
  };
}
