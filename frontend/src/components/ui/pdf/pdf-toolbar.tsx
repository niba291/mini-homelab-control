"use client";

import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { TEXT } from "@/config/texts";
import { MAX_ZOOM, MIN_ZOOM } from "@/components/ui/pdf/pdf-constants";

interface PdfToolbarProps {
  page: number;
  pageCount: number;
  zoom: number;
  expanded: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onGoToPage: (page: number) => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onResetZoom: () => void;
  onToggleFullscreen: () => void;
}

export default function PdfToolbar({
  page,
  pageCount,
  zoom,
  expanded,
  onPrevious,
  onNext,
  onGoToPage,
  onZoomOut,
  onZoomIn,
  onResetZoom,
  onToggleFullscreen,
}: PdfToolbarProps) {
  const commit = (input: HTMLInputElement) => {
    const parsed = Number.parseInt(input.value, 10);
    const target = Number.isFinite(parsed)
      ? Math.min(pageCount, Math.max(1, parsed))
      : page;

    input.value = String(target);
    if (target !== page) onGoToPage(target);
  };

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-b border-white/10 px-3 py-2 text-white">
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-white hover:bg-white/10 hover:text-white"
        onClick={onPrevious}
        disabled={page <= 1 || pageCount === 0}
        aria-label={TEXT.media.pdfPreviousPage}
        title={TEXT.media.pdfPreviousPage}
      >
        <Icon name="previous" />
      </Button>
      <input
        key={page}
        type="number"
        min={1}
        max={pageCount || 1}
        defaultValue={page}
        disabled={pageCount === 0}
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit(event.currentTarget);
          }
        }}
        aria-label={TEXT.media.pdfGoToPage}
        className="w-14 rounded border border-white/20 bg-white/5 px-1 py-0.5 text-center font-mono text-xs text-white outline-none focus:border-white/50 disabled:opacity-50"
      />
      <span
        aria-live="polite"
        className="min-w-24 text-center font-mono text-xs"
      >
        {TEXT.media.pdfPage} {page} {TEXT.media.pdfOf} {pageCount || "—"}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-white hover:bg-white/10 hover:text-white"
        onClick={onNext}
        disabled={pageCount === 0 || page >= pageCount}
        aria-label={TEXT.media.pdfNextPage}
        title={TEXT.media.pdfNextPage}
      >
        <Icon name="next" />
      </Button>
      <span className="mx-1 h-5 border-l border-white/20" />
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-white hover:bg-white/10 hover:text-white"
        onClick={onZoomOut}
        disabled={zoom <= MIN_ZOOM}
        aria-label={TEXT.media.zoomOut}
        title={TEXT.media.zoomOut}
      >
        <Icon name="remove" />
      </Button>
      <span className="min-w-10 text-center font-mono text-xs">
        {Math.round(zoom * 100)}%
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-white hover:bg-white/10 hover:text-white"
        onClick={onZoomIn}
        disabled={zoom >= MAX_ZOOM}
        aria-label={TEXT.media.zoomIn}
        title={TEXT.media.zoomIn}
      >
        <Icon name="add" />
      </Button>
      <Button
        variant="link"
        size="xs"
        className="text-white hover:text-white/80"
        onClick={onResetZoom}
        disabled={!expanded && zoom === 1}
      >
        <Icon name="reset" /> <span className="max-[801px]:hidden">{TEXT.media.resetZoom}</span>
      </Button>
      <span className="mx-1 h-5 border-l border-white/20" />
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-white hover:bg-white/10 hover:text-white"
        onClick={onToggleFullscreen}
        aria-label={
          expanded ? TEXT.media.pdfExitFullscreen : TEXT.media.pdfFullscreen
        }
        title={
          expanded ? TEXT.media.pdfExitFullscreen : TEXT.media.pdfFullscreen
        }
      >
        <Icon name="fullscreen" />
      </Button>
    </div>
  );
}
