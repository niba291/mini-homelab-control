"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_SORT_DIRECTION } from "@/config/file-options";
import { useSettings } from "@/hooks/use-settings";
import { FileSort, FileSortField, SortDirection } from "@/utils/api";

export type { FileSortField, SortDirection };

let sessionSort: FileSort | null = null;

export function useFileSort() {
  const { settings } = useSettings();
  const initialSettings = useRef(settings);
  const [sort, setSortState] = useState<FileSort>(
    () =>
      sessionSort ?? {
        field: "name",
        direction: DEFAULT_SORT_DIRECTION.name,
      }
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (sessionSort) {
        setSortState(sessionSort);
        return;
      }
      const field = initialSettings.current.defaultSortField;
      setSortState({
        field,
        direction: DEFAULT_SORT_DIRECTION[field],
      });
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  const toggleSort = (field: FileSortField) => {
    const next =
      sort.field === field
        ? {
            field,
            direction: (sort.direction === "asc" ? "desc" : "asc") as SortDirection,
          }
        : { field, direction: DEFAULT_SORT_DIRECTION[field] };
    sessionSort = next;
    setSortState(next);
  };

  return { sort, toggleSort };
}
