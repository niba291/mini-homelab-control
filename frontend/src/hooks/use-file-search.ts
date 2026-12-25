"use client";

import { useMemo } from "react";
import { FileEntry } from "@/utils/api";
import { FileTypeFilter, matchesTypeFilter } from "@/utils/media";

interface UseFileSearchOptions {
  entries: FileEntry[];
  showHidden: boolean;
  typeFilter: FileTypeFilter;
}

export function useFileSearch({
  entries,
  showHidden,
  typeFilter,
}: UseFileSearchOptions) {
  const filteredEntries = useMemo(
    () =>
      entries.filter((entry) => {
        if (!showHidden && entry.name.startsWith(".")) return false;
        return matchesTypeFilter(entry.name, entry.is_dir, typeFilter);
      }),
    [entries, showHidden, typeFilter]
  );

  return { filteredEntries };
}
