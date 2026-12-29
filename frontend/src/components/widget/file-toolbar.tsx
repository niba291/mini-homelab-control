"use client";

import { useEffect, useRef, useState } from "react";
import { FileTypeFilter } from "@/utils/media";
import { TEXT } from "@/config/texts";
import { Button, ListItem } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { Input } from "@/components/ui/inputs";
import { MenuPanel } from "@/components/ui/overlays";
import SectionLabel from "@/components/ui/section-label";
import ViewOptions, {
  ViewOptionsContent,
} from "@/components/widget/view-options";
import ViewModeOptions, {
  type ViewMode,
} from "@/components/widget/view-mode-options";
import { useSettings } from "@/hooks/use-settings";
import { ICON_COLORS, type IconName } from "@/config/icons";
import { cn } from "@/utils/cn";

type OpenMenu = "new" | "mobile" | null;

interface FileToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  showHidden: boolean;
  onShowHiddenChange: (value: boolean) => void;
  typeFilter: FileTypeFilter;
  onTypeFilterChange: (value: FileTypeFilter) => void;
  selectionMode: boolean;
  onToggleSelectionMode: () => void;
  onNewFolder: () => void;
  onNewDocument: () => void;
  onUploadFile: () => void;
  onUploadFolder: () => void;
}

export default function FileToolbar({
  search,
  onSearchChange,
  viewMode,
  onViewModeChange,
  showHidden,
  onShowHiddenChange,
  typeFilter,
  onTypeFilterChange,
  selectionMode,
  onToggleSelectionMode,
  onNewFolder,
  onNewDocument,
  onUploadFile,
  onUploadFolder,
}: FileToolbarProps) {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const { openSettings, shortcuts } = useSettings();

  useEffect(() => {
    if (!openMenu) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!toolbarRef.current?.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === (shortcuts["close"] ?? "Escape")) setOpenMenu(null);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenu, shortcuts]);

  const actions: { label: string; icon: IconName; run: () => void }[] = [
    { label: TEXT.button.newFolder, icon: "folder", run: onNewFolder },
    { label: TEXT.button.newDocument, icon: "document", run: onNewDocument },
    { label: TEXT.button.uploadFile, icon: "upload", run: onUploadFile },
    { label: TEXT.button.uploadFolder, icon: "folder", run: onUploadFolder },
  ];

  const runAction = (run: () => void) => {
    setOpenMenu(null);
    run();
  };

  const filtersActive = showHidden || typeFilter !== "all";

  return (
    <div
      ref={toolbarRef}
      className="flex items-center gap-2 border-b border-border px-3 py-2 md:gap-4 md:px-6 md:py-3"
    >
      <div className="relative min-w-0 flex-1 md:max-w-2xl">
        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-subtle text-sm">
          <Icon name="search" />
        </span>
        <Input
          variant="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          onFocus={() => setOpenMenu(null)}
          placeholder={TEXT.placeholder.search}
        />
      </div>

      <div className="hidden items-center gap-2 md:ml-auto md:flex">
        <Button
          variant="ghost"
          size="none"
          pill
          aria-label={TEXT.files.selectMultiple}
          aria-pressed={selectionMode}
          className={cn(
            "h-10 w-10 px-0 text-base",
            selectionMode && "bg-primary-soft text-primary-strong hover:bg-primary-soft"
          )}
          onClick={onToggleSelectionMode}
        >
          <span className="leading-none"><Icon name="select" /></span>
        </Button>

        <ViewModeOptions value={viewMode} onChange={onViewModeChange} />

        <ViewOptions
          showHidden={showHidden}
          onShowHiddenChange={onShowHiddenChange}
          typeFilter={typeFilter}
          onTypeFilterChange={onTypeFilterChange}
        />

        <div className="relative">
          <Button
            variant="secondary"
            size="none"
            pill
            aria-label={TEXT.button.new}
            aria-expanded={openMenu === "new"}
            aria-haspopup="true"
            className="h-10 px-4 text-sm shadow-sm hover:shadow"
            onClick={() =>
              setOpenMenu(openMenu === "new" ? null : "new")
            }
          >
            <span className="text-base leading-none">
              <Icon name="add" />
            </span>
            <span>{TEXT.button.new}</span>
          </Button>

          {openMenu === "new" && (
            <MenuPanel
              elevation="lg"
              className="absolute right-0 mt-2 w-52 py-2 z-20"
            >
              {actions.map((action) => (
                <ListItem
                  key={action.label}
                  size="lg"
                  leading={
                    <span className="leading-none">
                      <Icon name={action.icon} className={ICON_COLORS[action.icon]} />
                    </span>
                  }
                  onClick={() => runAction(action.run)}
                >
                  {action.label}
                </ListItem>
              ))}
            </MenuPanel>
          )}
        </div>
      </div>

      <div className="relative flex items-center gap-2 md:hidden">
        <Button
          variant="ghost"
          size="none"
          pill
          aria-label={TEXT.files.selectMultiple}
          aria-pressed={selectionMode}
          className={cn(
            "h-10 w-10 px-0 text-base",
            selectionMode && "bg-primary-soft text-primary-strong hover:bg-primary-soft"
          )}
          onClick={onToggleSelectionMode}
        >
          <Icon name="select" />
        </Button>

        <Button
          variant="secondary"
          active={filtersActive}
          size="none"
          pill
          aria-label={TEXT.button.options}
          aria-expanded={openMenu === "mobile"}
          aria-haspopup="true"
          className="h-10 w-10 px-0 text-base shadow-sm"
          onClick={() =>
            setOpenMenu(openMenu === "mobile" ? null : "mobile")
          }
        >
          <Icon name="menu" />
        </Button>

        {openMenu === "mobile" && (
          <div className="fixed inset-0 z-50">
            <div
              className="absolute inset-0 bg-overlay/60 backdrop-blur-sm"
              onClick={() => setOpenMenu(null)}
            />

            <div
              role="dialog"
              aria-modal="true"
              aria-label={TEXT.button.options}
              className="absolute inset-y-0 right-0 flex w-80 max-w-[85vw] flex-col border-l border-border bg-surface shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                <p className="text-sm font-semibold text-foreground">
                  {TEXT.button.options}
                </p>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={TEXT.common.close}
                  onClick={() => setOpenMenu(null)}
                >
                  <Icon name="close" className="rotate-45" />
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto py-2">
                <SectionLabel className="px-4 pt-1 pb-1.5">
                  {TEXT.viewOptions.title}
                </SectionLabel>
                <ViewModeOptions
                  value={viewMode}
                  onChange={onViewModeChange}
                  variant="list"
                />

                <div className="my-1 border-t border-border-subtle" />

                <ViewOptionsContent
                  showHidden={showHidden}
                  onShowHiddenChange={onShowHiddenChange}
                  typeFilter={typeFilter}
                  onTypeFilterChange={onTypeFilterChange}
                />

                <div className="my-1 border-t border-border-subtle" />

                <SectionLabel className="px-4 pt-1.5 pb-1">
                  {TEXT.button.new}
                </SectionLabel>
                <div className="px-2 pb-1">
                  {actions.map((action) => (
                    <ListItem
                      key={action.label}
                      size="sm"
                      leading={
                        <span className="text-base leading-none">
                          <Icon name={action.icon} className={ICON_COLORS[action.icon]} />
                        </span>
                      }
                      onClick={() => runAction(action.run)}
                    >
                      {action.label}
                    </ListItem>
                  ))}
                </div>

                <div className="my-1 border-t border-border-subtle" />

                <div className="px-2 pb-1">
                  <ListItem
                    size="sm"
                    leading={
                      <span className="text-base leading-none">
                        <Icon name="settings" />
                      </span>
                    }
                    onClick={() => {
                      setOpenMenu(null);
                      openSettings();
                    }}
                  >
                    {TEXT.settings.title}
                  </ListItem>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
