"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FileEntry } from "@/utils/api";

export interface LassoRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface UseFileSelectionOptions {
  path: string;
  entries: FileEntry[];
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  additive: boolean;
  base: Set<string>;
  active: boolean;
}

interface PointerPosition {
  x: number;
  y: number;
}

interface CachedItem {
  path: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const LASSO_THRESHOLD = 4;
const AUTO_SCROLL_EDGE = 80;
const AUTO_SCROLL_MAX = 20;

function intersects(
  area: { left: number; top: number; right: number; bottom: number },
  rect: { left: number; top: number; right: number; bottom: number }
): boolean {
  return (
    area.left < rect.right &&
    area.right > rect.left &&
    area.top < rect.bottom &&
    area.bottom > rect.top
  );
}

export function useFileSelection({ path, entries }: UseFileSelectionOptions) {
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const selectedPathsRef = useRef(selectedPaths);
  useLayoutEffect(() => {
    selectedPathsRef.current = selectedPaths;
  }, [selectedPaths]);
  const [activePath, setActivePath] = useState(path);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const lassoRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const pointerRef = useRef<PointerPosition | null>(null);
  const itemsRef = useRef<CachedItem[]>([]);
  const frameRef = useRef<number | null>(null);
  const lastSelectionRef = useRef<Set<string> | null>(null);
  const suppressClickRef = useRef(false);
  const anchorRef = useRef<string | null>(null);

  if (activePath !== path) {
    setActivePath(path);
    setSelectedPaths(new Set());
    setSelectionMode(false);
  }

  const hideLasso = useCallback(() => {
    const lasso = lassoRef.current;
    if (lasso) lasso.style.display = "none";
    surfaceRef.current?.classList.remove("select-none");
  }, []);

  useEffect(() => {
    dragRef.current = null;
    pointerRef.current = null;
    anchorRef.current = null;
    lastSelectionRef.current = null;
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    hideLasso();
  }, [path, hideLasso]);

  const cacheItems = useCallback(() => {
    const surface = surfaceRef.current;
    if (!surface) return;
    const surfaceRect = surface.getBoundingClientRect();
    const items: CachedItem[] = [];
    surface
      .querySelectorAll<HTMLElement>("[data-file-path]")
      .forEach((element) => {
        const itemPath = element.dataset.filePath;
        if (!itemPath) return;
        const rect = element.getBoundingClientRect();
        items.push({
          path: itemPath,
          left: rect.left - surfaceRect.left,
          top: rect.top - surfaceRect.top,
          right: rect.right - surfaceRect.left,
          bottom: rect.bottom - surfaceRect.top,
        });
      });
    itemsRef.current = items;
  }, []);

  useEffect(() => {
    if (dragRef.current?.active) cacheItems();
  }, [entries, cacheItems]);

  const clearSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedPaths(new Set());
    anchorRef.current = null;
  }, []);

  useEffect(() => {
    if (selectedPaths.size === 0 && !selectionMode) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector('[role="dialog"]')) return;
      clearSelection();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [clearSelection, selectedPaths.size, selectionMode]);

  const changeSelectionMode = useCallback(
    (enabled: boolean) => {
      if (!enabled) {
        clearSelection();
      } else {
        setSelectionMode(enabled);
      }
    },
    [clearSelection]
  );

  const togglePath = useCallback((target: string) => {
    setSelectedPaths((current) => {
      const next = new Set(current);
      if (next.has(target)) next.delete(target);
      else next.add(target);
      return next;
    });
    anchorRef.current = target;
  }, []);

  const selectRange = useCallback(
    (target: string) => {
      const paths = entries.map((entry) => entry.path);
      const targetIndex = paths.indexOf(target);
      if (targetIndex === -1) return;

      const anchor = anchorRef.current;
      const anchorIndex = anchor ? paths.indexOf(anchor) : -1;
      if (anchorIndex === -1) {
        setSelectedPaths(new Set([target]));
        anchorRef.current = target;
        return;
      }

      const from = Math.min(anchorIndex, targetIndex);
      const to = Math.max(anchorIndex, targetIndex);
      setSelectedPaths(new Set(paths.slice(from, to + 1)));
    },
    [entries]
  );

  const handleItemClick = useCallback(
    (entry: FileEntry, event: React.MouseEvent): boolean => {
      if (event.shiftKey) {
        selectRange(entry.path);
        return true;
      }

      if (event.ctrlKey || event.metaKey || selectionMode) {
        togglePath(entry.path);
        return true;
      }

      if (selectedPathsRef.current.size > 0) clearSelection();
      return false;
    },
    [clearSelection, selectRange, selectionMode, togglePath]
  );

  const updateDrag = useCallback(() => {
    const drag = dragRef.current;
    const pointer = pointerRef.current;
    const surface = surfaceRef.current;
    if (!drag || !drag.active || !pointer || !surface) return;

    const surfaceRect = surface.getBoundingClientRect();
    const scroller = surface.parentElement;
    if (scroller) {
      const rect = scroller.getBoundingClientRect();
      const y = pointer.y;
      if (y < rect.top + AUTO_SCROLL_EDGE) {
        const speed = Math.min(
          AUTO_SCROLL_MAX,
          Math.max(
            4,
            Math.round(
              ((rect.top + AUTO_SCROLL_EDGE - y) / AUTO_SCROLL_EDGE) *
                AUTO_SCROLL_MAX
            )
          )
        );
        scroller.scrollTop -= speed;
      } else if (y > rect.bottom - AUTO_SCROLL_EDGE) {
        const speed = Math.min(
          AUTO_SCROLL_MAX,
          Math.max(
            4,
            Math.round(
              ((y - (rect.bottom - AUTO_SCROLL_EDGE)) / AUTO_SCROLL_EDGE) *
                AUTO_SCROLL_MAX
            )
          )
        );
        scroller.scrollTop += speed;
      }
    }

    const currentX = pointer.x - surfaceRect.left;
    const currentY = pointer.y - surfaceRect.top;
    const left = Math.min(drag.originX, currentX);
    const top = Math.min(drag.originY, currentY);
    const width = Math.abs(currentX - drag.originX);
    const height = Math.abs(currentY - drag.originY);

    const lasso = lassoRef.current;
    if (lasso) {
      lasso.style.display = "block";
      lasso.style.left = `${left}px`;
      lasso.style.top = `${top}px`;
      lasso.style.width = `${width}px`;
      lasso.style.height = `${height}px`;
    }

    const area = {
      left,
      top,
      right: left + width,
      bottom: top + height,
    };
    const next = new Set(drag.additive ? drag.base : []);
    for (const item of itemsRef.current) {
      if (intersects(area, item)) next.add(item.path);
    }

    const previous = lastSelectionRef.current;
    let same = false;
    if (previous && previous.size === next.size) {
      same = true;
      for (const itemPath of next) {
        if (!previous.has(itemPath)) {
          same = false;
          break;
        }
      }
    }
    if (!same) {
      lastSelectionRef.current = next;
      setSelectedPaths(next);
    }
  }, []);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 || event.pointerType === "touch") return;

      const target = event.target as HTMLElement;
      if (target.closest("button, a, input, select, textarea")) {
        return;
      }
      const fileElement = target.closest<HTMLElement>("[data-file-path]");
      if (fileElement) {
        const itemPath = fileElement.dataset.filePath;
        if (!selectionMode || (itemPath && selectedPaths.has(itemPath))) {
          return;
        }
      } else if (!selectionMode && target.closest("[role='button']")) {
        return;
      }

      const surface = surfaceRef.current;
      if (!surface) return;

      const rect = surface.getBoundingClientRect();
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: event.clientX - rect.left,
        originY: event.clientY - rect.top,
        additive: event.ctrlKey || event.metaKey,
        base: new Set(selectedPaths),
        active: false,
      };
      pointerRef.current = { x: event.clientX, y: event.clientY };
      lastSelectionRef.current = null;
    },
    [selectedPaths, selectionMode]
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      const surface = surfaceRef.current;
      if (!drag || !surface || drag.pointerId !== event.pointerId) return;

      pointerRef.current = { x: event.clientX, y: event.clientY };

      if (!drag.active) {
        const distance = Math.hypot(
          event.clientX - drag.startX,
          event.clientY - drag.startY
        );
        if (distance < LASSO_THRESHOLD) return;
        drag.active = true;
        surface.setPointerCapture(event.pointerId);
        cacheItems();
        surface.classList.add("select-none");
        setSelectionMode(entries.length > 0);
        const tick = () => {
          const current = dragRef.current;
          if (!current || !current.active) {
            frameRef.current = null;
            return;
          }
          updateDrag();
          frameRef.current = requestAnimationFrame(tick);
        };
        frameRef.current = requestAnimationFrame(tick);
      }

      event.preventDefault();
    },
    [cacheItems, entries.length, updateDrag]
  );

  const handlePointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;

      dragRef.current = null;
      pointerRef.current = null;
      lastSelectionRef.current = null;
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }

      const surface = surfaceRef.current;
      if (surface?.hasPointerCapture(event.pointerId)) {
        surface.releasePointerCapture(event.pointerId);
      }

      if (!drag.active) return;

      hideLasso();
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    },
    [hideLasso]
  );

  const shouldSuppressClick = useCallback(() => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  }, []);

  const selectedEntries = useMemo(
    () => entries.filter((entry) => selectedPaths.has(entry.path)),
    [entries, selectedPaths]
  );

  return {
    selectionMode,
    changeSelectionMode,
    selectedPaths,
    selectedEntries,
    lassoRef,
    surfaceRef,
    handleItemClick,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    shouldSuppressClick,
    clearSelection,
  };
}
