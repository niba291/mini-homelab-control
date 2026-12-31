"use client";

import { useEffect, useRef, useState } from "react";
import { VIEW_OPTIONS_STORAGE_KEY } from "@/config/settings";
import { useSettings } from "@/hooks/use-settings";
import { FileTypeFilter } from "@/utils/media";

const VIEW_OPTIONS_KEY = VIEW_OPTIONS_STORAGE_KEY;

interface StoredViewOptions {
  viewMode: "list" | "grid";
}

let sessionShowHidden: boolean | null = null;
let sessionTypeFilter: FileTypeFilter | null = null;

function readStoredViewMode(): "list" | "grid" | null {
  try {
    const raw = window.localStorage.getItem(VIEW_OPTIONS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredViewOptions>;
    return parsed.viewMode === "list" || parsed.viewMode === "grid"
      ? parsed.viewMode
      : null;
  } catch {
    return null;
  }
}

function writeStoredViewMode(viewMode: "list" | "grid") {
  try {
    window.localStorage.setItem(
      VIEW_OPTIONS_KEY,
      JSON.stringify({ viewMode })
    );
  } catch {
    return;
  }
}

export function useFileViewOptions() {
  const { settings } = useSettings();
  const initialSettings = useRef(settings);
  const [showHidden, setShowHiddenState] = useState(
    () => sessionShowHidden ?? false
  );
  const [typeFilter, setTypeFilterState] = useState<FileTypeFilter>(
    () => sessionTypeFilter ?? "all"
  );
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (sessionShowHidden === null) {
        setShowHiddenState(initialSettings.current.defaultShowHidden);
      }
      if (sessionTypeFilter === null) {
        setTypeFilterState(initialSettings.current.defaultTypeFilter);
      }
      const storedMode = readStoredViewMode();
      if (storedMode) setViewMode(storedMode);
      setLoaded(true);
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    writeStoredViewMode(viewMode);
  }, [viewMode, loaded]);

  const setShowHidden = (value: boolean) => {
    sessionShowHidden = value;
    setShowHiddenState(value);
  };

  const setTypeFilter = (value: FileTypeFilter) => {
    sessionTypeFilter = value;
    setTypeFilterState(value);
  };

  return {
    showHidden,
    setShowHidden,
    typeFilter,
    setTypeFilter,
    viewMode,
    setViewMode,
  };
}
