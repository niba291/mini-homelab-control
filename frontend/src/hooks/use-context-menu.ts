"use client";

import { useCallback, useState } from "react";

export interface ContextMenuState<T> {
  x: number;
  y: number;
  entry?: T;
}

export function useContextMenu<T>() {
  const [menu, setMenu] = useState<ContextMenuState<T> | null>(null);

  const openForEntry = useCallback((entry: T, x: number, y: number) => {
    setMenu({ x, y, entry });
  }, []);

  const openAt = useCallback((x: number, y: number) => {
    setMenu({ x, y });
  }, []);

  const close = useCallback(() => setMenu(null), []);

  return { menu, openForEntry, openAt, close };
}
