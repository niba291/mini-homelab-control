"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FileEntry, FileInfo, getFileInfo } from "@/utils/api";
import { FileItem } from "@/components/ui/files";
import FileToolbar from "@/components/widget/file-toolbar";
import { EmptyState } from "@/components/ui/feedback";
import { ErrorState } from "@/components/ui/feedback";
import { FileListSkeleton } from "@/components/ui/files";
import { getMediaType } from "@/utils/media";
import { TEXT } from "@/config/texts";
import { FILE_SORT_FIELDS } from "@/config/file-options";
import { buildBreadcrumbs, getParentPath } from "@/utils/paths";
import { FILE_ENTRIES_MIME } from "@/utils/drag";
import { useFileListing } from "@/hooks/use-file-listing";
import { useFileViewOptions } from "@/hooks/use-file-view-options";
import { useFileSearch } from "@/hooks/use-file-search";
import { useFileUploads } from "@/hooks/use-file-uploads";
import { useFileActions } from "@/hooks/use-file-actions";
import { useFileMove } from "@/hooks/use-file-move";
import { useContextMenu } from "@/hooks/use-context-menu";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";
import { useFileSort } from "@/hooks/use-file-sort";
import FileSortHeader from "@/components/widget/file-sort-header";
import FileListHeader from "@/components/widget/file-list-header";
import FileClipboardBanner from "@/components/widget/file-clipboard-banner";
import FileContextMenu from "@/components/widget/file-context-menu";
import FileUploadPanel from "@/components/widget/file-upload-panel";
import FileSelectionBar from "@/components/widget/file-selection-bar";
import { useFileSelection } from "@/hooks/use-file-selection";
import {
  DeleteDialog,
  InfoDialog,
  NameDialog,
  RenameDialog,
  UploadDialog,
} from "@/components/widget/file-dialogs";

interface FileListProps {
  path: string;
  onNavigate: (path: string) => void;
  onFileSelect: (entry: FileEntry, mediaEntries: FileEntry[]) => void;
}

export default function FileList({
  path,
  onNavigate,
  onFileSelect,
}: FileListProps) {
  const { sort, toggleSort } = useFileSort();
  const [searchState, setSearchState] = useState({ path: "", value: "" });
  const [queryState, setQueryState] = useState({ path: "", value: "" });
  const [draggingSelection, setDraggingSelection] = useState(false);
  const search = searchState.path === path ? searchState.value : "";
  const query =
    queryState.path === path && search !== "" ? queryState.value : "";
  const setSearch = useCallback(
    (value: string) => {
      setSearchState({ path, value });
      if (value === "") setQueryState({ path, value: "" });
    },
    [path]
  );
  useEffect(() => {
    if (!search) return;
    const timer = window.setTimeout(() => {
      setQueryState({ path, value: search });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [path, search]);
  const {
    entries,
    total,
    hasMore,
    loading,
    loadingMore,
    error,
    setError,
    reload,
    loadMore,
  } = useFileListing(path, sort, query);
  const {
    showHidden,
    setShowHidden,
    typeFilter,
    setTypeFilter,
    viewMode,
    setViewMode,
  } = useFileViewOptions();
  const { filteredEntries } = useFileSearch({
    entries,
    showHidden,
    typeFilter,
  });
  const navigableMedia = useMemo(
    () =>
      filteredEntries.filter((entry) => {
        const type = getMediaType(entry.name);
        return (
          !entry.is_dir &&
          (type === "image" || type === "video" || type === "audio")
        );
      }),
    [filteredEntries]
  );
  const {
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
  } = useFileSelection({ path, entries });
  const openEntry = useCallback(
    (entry: FileEntry) => {
      if (entry.is_dir) onNavigate(entry.path);
      else onFileSelect(entry, navigableMedia);
    },
    [navigableMedia, onFileSelect, onNavigate]
  );
  const handleEntryClick = useCallback(
    (entry: FileEntry, event: React.MouseEvent) => {
      if (handleItemClick(entry, event)) return;
      openEntry(entry);
    },
    [handleItemClick, openEntry]
  );
  const selectedEntriesRef = useRef(selectedEntries);
  const selectedPathsRef = useRef(selectedPaths);
  useLayoutEffect(() => {
    selectedEntriesRef.current = selectedEntries;
    selectedPathsRef.current = selectedPaths;
  }, [selectedEntries, selectedPaths]);
  const getSelectedEntries = useCallback(
    () => selectedEntriesRef.current,
    []
  );
  const {
    clipboard,
    setClipboard,
    handleDropEntries,
    handleDropOnPath,
    handlePaste,
  } = useFileMove({ path, reload, onError: setError });
  const {
    menu,
    openForEntry: openEntryMenu,
    openAt: openBackgroundMenu,
    close: closeMenu,
  } = useContextMenu<FileEntry>();
  const {
    uploading,
    uploadJobs,
    preparingDrop,
    dragOverFiles,
    selectedFiles,
    uploadError,
    fileInputRef,
    folderInputRef: uploadFolderInputRef,
    handleFileChange,
    handleFolderChange,
    handleUpload,
    handleCancelUpload,
    openUploadDialog,
    openFolderDialog,
    clearFinishedUploads,
    handleFileDragEnter,
    handleFileDragLeave,
    handleFileDragOver,
    handleFileDrop,
  } = useFileUploads(path, reload, setError);
  const {
    creating,
    folderName,
    setFolderName,
    createError,
    setCreateError,
    folderInputRef,
    openCreate,
    handleCreate,
    handleCancelCreate,
    creatingDoc,
    docName,
    setDocName,
    docError,
    setDocError,
    docInputRef,
    openCreateDoc,
    handleCreateDoc,
    handleCancelCreateDoc,
    renaming,
    renameName,
    setRenameName,
    renameError,
    setRenameError,
    renameInputRef,
    openRename: handleStartRename,
    handleRename,
    handleCancelRename,
    deleting,
    openDelete: handleStartDelete,
    handleDelete,
    handleCancelDelete,
  } = useFileActions({
    path,
    reload,
    onError: setError,
    onCreatedFile: (entry) => onFileSelect(entry, navigableMedia),
  });

  const [infoEntry, setInfoEntry] = useState<FileEntry | null>(null);
  const [fileInfo, setFileInfo] = useState<FileInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(false);
  const [infoError, setInfoError] = useState<string | null>(null);

  const openInfo = async (entry: FileEntry) => {
    setInfoEntry(entry);
    setFileInfo(null);
    setInfoError(null);
    setInfoLoading(true);
    try {
      setFileInfo(await getFileInfo(entry.path));
    } catch (err) {
      setInfoError(
        err instanceof Error ? err.message : TEXT.error.fileInfo
      );
    } finally {
      setInfoLoading(false);
    }
  };

  const closeInfo = () => {
    setInfoEntry(null);
    setFileInfo(null);
    setInfoError(null);
    setInfoLoading(false);
  };

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (container) container.scrollTop = 0;
  }, [path, sort]);

  useEffect(() => {
    let velocity = 0;
    let frame: number | null = null;

    const tick = () => {
      const container = scrollContainerRef.current;
      if (!container || velocity === 0) {
        frame = null;
        return;
      }
      container.scrollTop += velocity;
      frame = requestAnimationFrame(tick);
    };

    const stop = () => {
      velocity = 0;
    };

    const handleDragOver = (event: DragEvent) => {
      const types = event.dataTransfer?.types;
      if (!types || !Array.from(types).includes(FILE_ENTRIES_MIME)) return;
      const container = scrollContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const edge = 80;
      const y = event.clientY;
      if (y < rect.top + edge) {
        velocity = -Math.min(20, Math.max(4, Math.round(((rect.top + edge - y) / edge) * 20)));
      } else if (y > rect.bottom - edge) {
        velocity = Math.min(20, Math.max(4, Math.round(((y - (rect.bottom - edge)) / edge) * 20)));
      } else {
        velocity = 0;
      }
      if (velocity !== 0 && frame === null) {
        frame = requestAnimationFrame(tick);
      }
    };

    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("dragend", stop, true);
    window.addEventListener("drop", stop, true);
    return () => {
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("dragend", stop, true);
      window.removeEventListener("drop", stop, true);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, []);

  useInfiniteScroll({
    containerRef: scrollContainerRef,
    enabled: hasMore && !loading && !loadingMore && !error,
    onLoadMore: loadMore,
    threshold: 0.5,
    revision: filteredEntries.length,
  });

  const breadcrumbs = useMemo(() => buildBreadcrumbs(path), [path]);
  const parentPath = getParentPath(path);
  const parentLabel = parentPath
    ? parentPath === "/"
      ? TEXT.sidebar.drive
      : parentPath.split("/").filter(Boolean).pop()
    : undefined;

  const cutEntries = (targets: FileEntry[]) => {
    setClipboard(targets);
    clearSelection();
  };

  const confirmDelete = async () => {
    if (await handleDelete()) clearSelection();
  };

  const dropEntriesOnFolder = useCallback(
    (sources: FileEntry[], target: FileEntry) => {
      if (sources.some((source) => selectedPathsRef.current.has(source.path))) {
        clearSelection();
      }
      handleDropEntries(sources, target);
    },
    [clearSelection, handleDropEntries]
  );

  const dropOnPath = useCallback(
    (sources: FileEntry[], targetPath: string) => {
      if (sources.some((source) => selectedPathsRef.current.has(source.path))) {
        clearSelection();
      }
      handleDropOnPath(sources, targetPath);
    },
    [clearSelection, handleDropOnPath]
  );

  const handleSelectionDragStart = useCallback(
    () => setDraggingSelection(true),
    []
  );
  const handleSelectionDragEnd = useCallback(
    () => setDraggingSelection(false),
    []
  );
  const cutPaths = useMemo(
    () => new Set(clipboard?.map((item) => item.path) ?? []),
    [clipboard]
  );

  return (
    <div
      className="relative flex flex-col h-full min-h-0"
      onDragEnter={handleFileDragEnter}
      onDragLeave={handleFileDragLeave}
      onDragOver={handleFileDragOver}
      onDrop={handleFileDrop}
    >
      <input
        ref={uploadFolderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFolderChange}
      />
      <FileToolbar
        search={search}
        onSearchChange={setSearch}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        showHidden={showHidden}
        onShowHiddenChange={setShowHidden}
        typeFilter={typeFilter}
        onTypeFilterChange={setTypeFilter}
        selectionMode={selectionMode}
        onToggleSelectionMode={() => changeSelectionMode(!selectionMode)}
        onNewFolder={openCreate}
        onNewDocument={openCreateDoc}
        onUploadFile={openUploadDialog}
        onUploadFolder={openFolderDialog}
      />

      <FileListHeader
        breadcrumbs={breadcrumbs}
        total={total}
        loading={loading}
        onNavigate={onNavigate}
        onDropOnPath={dropOnPath}
      />

      {clipboard && clipboard.length > 0 && (
        <FileClipboardBanner
          entries={clipboard}
          upLabel={parentLabel}
          onMoveUp={
            parentPath
              ? (dragged) => dropOnPath(dragged, parentPath)
              : undefined
          }
          onPaste={() => {
            void handlePaste();
          }}
          onCancel={() => setClipboard(null)}
        />
      )}

      {selectedEntries.length > 0 && (
        <FileSelectionBar
          count={selectedEntries.length}
          onCut={() => cutEntries(selectedEntries)}
          onDelete={() => handleStartDelete(selectedEntries)}
          onClear={clearSelection}
        />
      )}

      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-auto"
      >
        {error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <div
            ref={surfaceRef}
            className={`relative min-h-full overflow-hidden py-4 ${
              viewMode === "grid" ? "px-6" : ""
            }`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onContextMenu={(event) => {
              event.preventDefault();
              openBackgroundMenu(event.clientX, event.clientY);
            }}
            onClick={(event) => {
              if (shouldSuppressClick()) return;
              if (event.target === event.currentTarget) {
                clearSelection();
                openBackgroundMenu(event.clientX, event.clientY);
              }
            }}
          >
            {viewMode === "list" && (
              <div className="hidden md:grid md:grid-cols-[1fr_110px_190px_40px] gap-4 px-4 py-2.5 border-b border-border-subtle">
                {FILE_SORT_FIELDS.map(({ value, label }) => (
                  <FileSortHeader
                    key={value}
                    field={value}
                    label={label}
                    activeField={sort.field}
                    direction={sort.direction}
                    onSort={toggleSort}
                  />
                ))}
                <span></span>
              </div>
            )}

            <div
              className={`flex flex-wrap items-center gap-1 px-4 py-2 ${
                viewMode === "list" ? "md:hidden" : ""
              }`}
            >
              <span className="mr-1 text-[11px] text-muted">
                {TEXT.label.sortBy}
              </span>
              {FILE_SORT_FIELDS.map(({ value, label }) => (
                <FileSortHeader
                  key={value}
                  field={value}
                  label={label}
                  activeField={sort.field}
                  direction={sort.direction}
                  onSort={toggleSort}
                />
              ))}
            </div>

            {loading && entries.length === 0 && (
              <FileListSkeleton
                viewMode={viewMode}
                rows={viewMode === "grid" ? 8 : 10}
              />
            )}

            {filteredEntries.length === 0 &&
              !loading &&
              !loadingMore &&
              !hasMore && (
                <EmptyState>
                  {search
                    ? TEXT.files.noResults(search)
                    : entries.length > 0
                      ? TEXT.files.noFilterResults
                      : TEXT.files.emptyFolder}
                </EmptyState>
              )}

            <div
              className={
                viewMode === "grid"
                  ? "grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3"
                  : undefined
              }
            >
              {filteredEntries.map((entry) => (
                <FileItem
                  key={entry.path}
                  entry={entry}
                  viewMode={viewMode}
                  onOpen={openEntry}
                  onClickEntry={handleEntryClick}
                  onRequestMenu={openEntryMenu}
                  onDropEntries={dropEntriesOnFolder}
                  onDragStart={handleSelectionDragStart}
                  onDragEnd={handleSelectionDragEnd}
                  isCut={
                    cutPaths.has(entry.path) ||
                    (draggingSelection && selectedPaths.has(entry.path))
                  }
                  isSelected={selectedPaths.has(entry.path)}
                  selectionMode={selectionMode}
                  getSelectedEntries={getSelectedEntries}
                />
              ))}
            </div>

            <div
              ref={lassoRef}
              className="pointer-events-none absolute z-30 border border-primary bg-primary/10"
              style={{ display: "none" }}
            />

            {loadingMore && (
              <div role="status" aria-live="polite">
                <span className="sr-only">{TEXT.files.loadingMore}</span>
                <FileListSkeleton
                  viewMode={viewMode}
                  rows={viewMode === "grid" ? 3 : 4}
                  className={viewMode === "grid" ? "pt-3" : "pt-1"}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <NameDialog
        open={creating}
        title={TEXT.modal.newFolder}
        placeholder={TEXT.placeholder.folderName}
        name={folderName}
        error={createError}
        inputRef={folderInputRef}
        onNameChange={(value) => {
          setFolderName(value);
          setCreateError(null);
        }}
        onSubmit={handleCreate}
        onCancel={handleCancelCreate}
      />

      <NameDialog
        open={creatingDoc}
        title={TEXT.modal.newDocument}
        placeholder={TEXT.placeholder.documentName}
        name={docName}
        error={docError}
        inputRef={docInputRef}
        onNameChange={(value) => {
          setDocName(value);
          setDocError(null);
        }}
        onSubmit={handleCreateDoc}
        onCancel={handleCancelCreateDoc}
      />

      <UploadDialog
        open={uploading}
        error={uploadError}
        files={selectedFiles}
        inputRef={fileInputRef}
        onFilesChange={handleFileChange}
        onSubmit={handleUpload}
        onCancel={handleCancelUpload}
      />

      <RenameDialog
        entry={renaming}
        name={renameName}
        error={renameError}
        inputRef={renameInputRef}
        onNameChange={(value) => {
          setRenameName(value);
          setRenameError(null);
        }}
        onSubmit={handleRename}
        onCancel={handleCancelRename}
      />

      <DeleteDialog
        entries={deleting}
        onConfirm={() => {
          void confirmDelete();
        }}
        onCancel={handleCancelDelete}
      />

      <InfoDialog
        open={!!infoEntry}
        entry={infoEntry}
        info={fileInfo}
        loading={infoLoading}
        error={infoError}
        onClose={closeInfo}
      />

      <FileUploadPanel
        dragOverFiles={dragOverFiles}
        preparingDrop={preparingDrop}
        jobs={uploadJobs}
        onClearFinished={clearFinishedUploads}
      />

      <FileContextMenu
        menu={menu}
        clipboard={clipboard}
        selectedEntries={selectedEntries}
        onCut={cutEntries}
        onInfo={(entry) => {
          void openInfo(entry);
        }}
        onRename={handleStartRename}
        onDelete={handleStartDelete}
        onPaste={() => {
          void handlePaste();
        }}
        onNewFolder={openCreate}
        onNewDocument={openCreateDoc}
        onUploadFile={openUploadDialog}
        onUploadFolder={openFolderDialog}
        onClose={closeMenu}
      />
    </div>
  );
}
