"use client";

import { useCallback, useEffect, useState } from "react";
import { FileEntry } from "@/utils/api";
import { getMediaType } from "@/utils/media";
import Sidebar from "@/components/widget/sidebar";
import FileList from "@/components/widget/file-list";
import CronPanel from "@/components/widget/cron-panel";
import ProcessesPanel from "@/components/widget/processes-panel";
import AppsPanel from "@/components/widget/apps-panel";
import { FileEditor, FileInfoViewer } from "@/components/ui/files";
import { MediaViewer } from "@/components/ui/media";
import { Terminal } from "@/components/ui/terminal";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { Dialog } from "@/components/ui/overlays";
import { ENV } from "@/config/env";
import { TEXT } from "@/config/texts";
import { MainView } from "@/config/views";
import { useSettings } from "@/hooks/use-settings";

export default function Home() {
  const [currentPath, setCurrentPath] = useState(ENV.initialPath);
  const [view, setView] = useState<MainView>("files");
  const [selectedFile, setSelectedFile] = useState<FileEntry | null>(null);
  const [mediaEntries, setMediaEntries] = useState<FileEntry[]>([]);
  const [terminalOpen, setTerminalOpen] = useState(ENV.terminalOpen);
  const [infoOpen, setInfoOpen] = useState(false);
  const [editorDirty, setEditorDirty] = useState(false);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const { shortcuts } = useSettings();

  const handleFileSelect = useCallback(
    (entry: FileEntry, entries: FileEntry[]) => {
      setSelectedFile(entry);
      setMediaEntries(entries);
    },
    []
  );

  const closeViewer = useCallback(() => {
    setSelectedFile(null);
    setMediaEntries([]);
    setInfoOpen(false);
    setCloseConfirmOpen(false);
  }, []);

  const requestCloseViewer = useCallback(() => {
    if (editorDirty) {
      setCloseConfirmOpen(true);
      return;
    }
    closeViewer();
  }, [editorDirty, closeViewer]);

  const navigate = useCallback((path: string) => {
    window.history.pushState(null, "", `?path=${encodeURIComponent(path)}`);
    setCurrentPath(path);
    setView("files");
    closeViewer();
  }, [closeViewer]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrentPath(params.get("path") || ENV.initialPath);

    const handlePop = () => {
      const p =
        new URLSearchParams(window.location.search).get("path") ||
        ENV.initialPath;
      setCurrentPath(p);
      setView("files");
      closeViewer();
    };

    window.addEventListener("popstate", handlePop);
    return () => window.removeEventListener("popstate", handlePop);
  }, [closeViewer]);

  const mediaType = selectedFile ? getMediaType(selectedFile.name) : "none";

  useEffect(() => {
    if (!selectedFile) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== (shortcuts["close"] ?? "Escape")) return;
      if (document.fullscreenElement) return;
      event.preventDefault();
      if (closeConfirmOpen) {
        setCloseConfirmOpen(false);
        return;
      }
      requestCloseViewer();
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [selectedFile, requestCloseViewer, shortcuts, closeConfirmOpen]);

  return (
    <div className="flex h-screen overflow-hidden bg-canvas text-foreground">
      <Sidebar
        currentPath={currentPath}
        onNavigate={navigate}
        view={view}
        onOpenView={setView}
        terminalOpen={terminalOpen}
        onToggleTerminal={() => setTerminalOpen((open) => !open)}
      />

      <main className="flex-1 flex flex-col min-w-0 h-full">
        <div className="flex-1 min-h-0">
          {view === "cron" ? (
            <CronPanel />
          ) : view === "processes" ? (
            <ProcessesPanel />
          ) : view === "apps" ? (
            <AppsPanel />
          ) : (
            <FileList
              path={currentPath}
              onNavigate={navigate}
              onFileSelect={handleFileSelect}
            />
          )}
        </div>

        {terminalOpen && (
          <div
            className="shrink-0 border-t border-terminal-border bg-terminal-bg"
            style={{ height: ENV.terminalHeight }}
          >
            <Terminal
              cwd={
                currentPath && currentPath !== "/" ? currentPath : undefined
              }
            />
          </div>
        )}
      </main>

      {selectedFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 md:p-10">
          <div
            className="flex h-full w-full justify-center gap-4"
            style={{ maxHeight: ENV.viewerMaxHeight }}
          >
            <div
              className="flex h-full min-w-0 flex-1"
              style={{ maxWidth: ENV.viewerMaxWidth }}
            >
              {mediaType === "image" ||
              mediaType === "video" ||
              mediaType === "audio" ||
              mediaType === "pdf" ? (
                <MediaViewer
                  entry={selectedFile}
                  entries={mediaEntries}
                  onNavigate={setSelectedFile}
                  onClose={closeViewer}
                  infoOpen={infoOpen}
                  onToggleInfo={() => setInfoOpen((open) => !open)}
                />
              ) : (
                <FileEditor
                  entry={selectedFile}
                  onClose={requestCloseViewer}
                  onDirtyChange={setEditorDirty}
                  infoOpen={infoOpen}
                  onToggleInfo={() => setInfoOpen((open) => !open)}
                />
              )}
            </div>
            <FileInfoViewer
              path={selectedFile.path}
              open={infoOpen}
              onClose={() => setInfoOpen(false)}
            />
          </div>
        </div>
      )}

      <Dialog
        open={closeConfirmOpen}
        title={TEXT.editor.unsavedTitle}
        titleId="editor-unsaved-title"
        onClose={() => setCloseConfirmOpen(false)}
        closeOnEscape
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setCloseConfirmOpen(false)}
            >
              <Icon name="close" className="rotate-45" />{" "}
              <span className="max-[801px]:hidden">{TEXT.common.cancel}</span>
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setCloseConfirmOpen(false);
                closeViewer();
              }}
            >
              <Icon name="close" className="rotate-45" />{" "}
              <span className="max-[801px]:hidden">
                {TEXT.editor.closeWithoutSaving}
              </span>
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">{TEXT.editor.unsavedWarning}</p>
      </Dialog>

      <Button
        variant="primary"
        size="fab"
        pill
        active={view === "processes"}
        onClick={() =>
          setView((current) =>
            current === "processes" ? "files" : "processes"
          )
        }
        className="md:hidden fixed bottom-4 right-20 z-40 shadow-lg"
        aria-label={TEXT.processes.title}
        aria-pressed={view === "processes"}
      >
        <Icon name="processes" />
      </Button>

      <Button
        variant="primary"
        size="fab"
        pill
        onClick={() => setTerminalOpen((open) => !open)}
        className="md:hidden fixed bottom-4 right-4 z-40 shadow-lg"
        aria-label="Terminal"
      >
        <Icon name="terminal" />
      </Button>
    </div>
  );
}
