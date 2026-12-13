"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Document, Page } from "react-pdf";
import { TEXT } from "@/config/texts";
import { cn } from "@/utils/cn";
import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import { useSwipeNavigation } from "@/hooks/use-swipe-navigation";
import { useSettings } from "@/hooks/use-settings";
import PdfThumbnailList from "@/components/ui/pdf/pdf-thumbnail";
import PdfToolbar from "@/components/ui/pdf/pdf-toolbar";
import {
  EXPANDED_PADDING,
  FALLBACK_PAGE_RATIO,
  MAX_CANVAS_AREA,
  MAX_CANVAS_PIXEL_RATIO,
  MAX_CANVAS_SIDE,
  MAX_PAGE_WIDTH,
  MAX_RATIO_CACHE_ENTRIES,
  MAX_ZOOM,
  MIN_ZOOM,
  VIEWER_PADDING,
} from "@/components/ui/pdf/pdf-constants";
import "@/utils/pdf";
import "react-pdf/dist/Page/TextLayer.css";

interface PdfViewerProps {
  fileUrl: string;
  fileName: string;
  filePath: string;
  version: string | null;
}

interface PdfState {
  fileUrl: string;
  page: number;
  pageCount: number;
  zoom: number;
}

interface PdfDocument {
  numPages: number;
}

function resolvePage(
  current: PdfState,
  fileUrl: string,
  resolve: (page: number) => number
): PdfState {
  const base =
    current.fileUrl === fileUrl
      ? current
      : { fileUrl, page: 1, pageCount: 0, zoom: 1 };

  if (base.pageCount < 1) {
    return base === current ? current : { ...base, fileUrl };
  }

  const page = Math.min(base.pageCount, Math.max(1, resolve(base.page)));
  if (base === current && page === current.page) return current;

  return {
    ...base,
    fileUrl,
    page,
  };
}

function resolveCanvasPixelRatio(width: number, height: number) {
  if (typeof window === "undefined" || width <= 0 || height <= 0) return 1;

  return Math.max(
    0.1,
    Math.min(
      window.devicePixelRatio || 1,
      MAX_CANVAS_PIXEL_RATIO,
      MAX_CANVAS_SIDE / width,
      MAX_CANVAS_SIDE / height,
      Math.sqrt(MAX_CANVAS_AREA / (width * height))
    )
  );
}

export default function PdfViewer({
  fileUrl,
  fileName,
  filePath,
  version,
}: PdfViewerProps) {
  const { settings, shortcuts } = useSettings();
  const [pdfState, setPdfState] = useState<PdfState>({
    fileUrl,
    page: 1,
    pageCount: 0,
    zoom: 1,
  });
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [ratioState, setRatioState] = useState({
    fileUrl: "",
    page: 0,
    ratio: 0,
  });
  const [ratioCache, setRatioCache] = useState<Record<string, number>>({});
  const [renderedPage, setRenderedPage] = useState({ fileUrl: "", page: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [pageRetry, setPageRetry] = useState(0);
  const [pageError, setPageError] = useState<{
    fileUrl: string;
    page: number;
  } | null>(null);
  const documentOptions = useMemo(
    () => ({
      disableAutoFetch: true,
      isEvalSupported: false,
      cMapUrl: "/pdfjs/cmaps/",
      cMapPacked: true,
      standardFontDataUrl: "/pdfjs/standard_fonts/",
    }),
    []
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const expandedRef = useRef(false);
  const autoFitRef = useRef(true);
  const isFullscreenRef = useRef(false);
  const pageRatioRef = useRef(0);
  const state = pdfState.fileUrl === fileUrl
    ? pdfState
    : { fileUrl, page: 1, pageCount: 0, zoom: 1 };
  const expanded = isFullscreen || isMaximized;
  const cachedRatio = ratioCache[`${fileUrl}:${state.page}`];
  const pageRatio =
    cachedRatio ??
    (ratioState.fileUrl === fileUrl ? ratioState.ratio : 0);

  const updateState = useCallback(
    (changes: Partial<Omit<PdfState, "fileUrl">>) => {
      setPdfState((current) => {
        const base = current.fileUrl === fileUrl
          ? current
          : { fileUrl, page: 1, pageCount: 0, zoom: 1 };

        return { ...base, ...changes, fileUrl };
      });
    },
    [fileUrl]
  );

  const handleDocumentLoad = useCallback(
    (document: PdfDocument) => {
      setPageError(null);
      setPdfState((current) =>
        current.fileUrl === fileUrl
          ? { ...current, pageCount: document.numPages }
          : {
              fileUrl,
              page: 1,
              pageCount: document.numPages,
              zoom: 1,
            }
      );
    },
    [fileUrl]
  );

  const changePage = useCallback(
    (delta: number) => {
      setPageError(null);
      setPageRetry(0);
      setPdfState((current) =>
        resolvePage(current, fileUrl, (page) => page + delta)
      );
    },
    [fileUrl]
  );

  const goToPage = useCallback(
    (page: number) => {
      setPageError(null);
      setPageRetry(0);
      setPdfState((current) => resolvePage(current, fileUrl, () => page));
    },
    [fileUrl]
  );

  const changeZoom = (zoom: number) => {
    autoFitRef.current = false;
    updateState({ zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) });
  };

  const isContainerScrollable = () => {
    const container = containerRef.current;
    return !!container && container.scrollWidth > container.clientWidth + 1;
  };

  const { handleTouchStart, handleTouchEnd } = useSwipeNavigation({
    enabled: state.pageCount > 0,
    keyboardEnabled: settings.keyboardNavigation,
    touchEnabled: settings.swipeNavigation,
    previousKey: shortcuts["media:previous"] ?? "ArrowLeft",
    nextKey: shortcuts["media:next"] ?? "ArrowRight",
    onPrevious: () => changePage(-1),
    onNext: () => changePage(1),
    touchMoveTargetRef: containerRef,
    canSwipe: () => !isContainerScrollable(),
  });

  const fitZoomForRatio = useCallback((ratio: number) => {
    const container = containerRef.current;
    if (!container || ratio <= 0) return null;

    const padding = expandedRef.current ? EXPANDED_PADDING : VIEWER_PADDING;
    const availableWidth = Math.max(1, container.clientWidth - padding);
    const availableHeight = Math.max(1, container.clientHeight - padding);
    const width = Math.max(1, Math.min(availableWidth, MAX_PAGE_WIDTH));
    const height = width * ratio;
    const zoom = Math.min(availableWidth / width, availableHeight / height);

    return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
  }, []);

  const applyFit = useCallback(() => {
    if (!autoFitRef.current) return;

    const zoom = fitZoomForRatio(pageRatioRef.current);
    if (zoom === null) return;

    setPdfState((current) =>
      current.fileUrl === fileUrl && Math.abs(current.zoom - zoom) > 0.001
        ? { ...current, zoom }
        : current
    );
  }, [fileUrl, fitZoomForRatio]);

  const handlePageLoad = useCallback(
    (page: {
      pageNumber: number;
      originalWidth: number;
      originalHeight: number;
    }) => {
      if (!page.originalWidth || !page.originalHeight) return;

      const ratio = page.originalHeight / page.originalWidth;
      const ratioKey = `${fileUrl}:${page.pageNumber}`;
      setRatioCache((current) => {
        if (current[ratioKey] === ratio) return current;

        const next = { ...current, [ratioKey]: ratio };
        const keys = Object.keys(next);
        if (keys.length <= MAX_RATIO_CACHE_ENTRIES) return next;

        return Object.fromEntries(
          keys
            .slice(keys.length - MAX_RATIO_CACHE_ENTRIES)
            .map((key) => [key, next[key]])
        );
      });
      pageRatioRef.current = ratio;
      setRatioState((current) =>
        current.fileUrl === fileUrl &&
        current.page === page.pageNumber &&
        current.ratio === ratio
          ? current
          : { fileUrl, page: page.pageNumber, ratio }
      );

      if (!expandedRef.current) return;
      applyFit();
    },
    [applyFit, fileUrl]
  );

  const handlePageRender = useCallback(
    (page: { pageNumber: number }) => {
      setPageError((current) =>
        current?.fileUrl === fileUrl && current.page === page.pageNumber
          ? null
          : current
      );
      setRenderedPage((current) =>
        current.fileUrl === fileUrl && current.page === page.pageNumber
          ? current
          : { fileUrl, page: page.pageNumber }
      );
    },
    [fileUrl]
  );

  useEffect(() => {
    if (state.pageCount < 1) return;

    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(() => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width < 1 || height < 1) return;

      setContainerSize((current) =>
        current.width === width && current.height === height
          ? current
          : { width, height }
      );
      if (!expandedRef.current) return;
      applyFit();
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, [applyFit, state.pageCount]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const fullscreen = document.fullscreenElement === rootRef.current;
      const wasFullscreen = isFullscreenRef.current;
      isFullscreenRef.current = fullscreen;
      expandedRef.current = fullscreen;
      setIsFullscreen(fullscreen);

      if (!fullscreen) {
        if (wasFullscreen) updateState({ zoom: 1 });
        return;
      }

      setIsMaximized(false);
      autoFitRef.current = true;
      applyFit();
      requestAnimationFrame(applyFit);
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, [applyFit, updateState]);

  useEffect(() => {
    const handleViewportChange = () => {
      if (!expandedRef.current) return;
      applyFit();
    };

    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("orientationchange", handleViewportChange);
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", handleViewportChange);

    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("orientationchange", handleViewportChange);
      viewport?.removeEventListener("resize", handleViewportChange);
    };
  }, [applyFit]);

  useEffect(() => {
    if (!isMaximized) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== (shortcuts["close"] ?? "Escape")) return;
      event.preventDefault();
      event.stopPropagation();
      expandedRef.current = false;
      setIsMaximized(false);
      updateState({ zoom: 1 });
    };

    window.addEventListener("keydown", handleEscape, true);
    return () => window.removeEventListener("keydown", handleEscape, true);
  }, [isMaximized, updateState, shortcuts]);

  useEffect(() => {
    if (!isMaximized) return;

    const body = document.body;
    const previousOverflow = body.style.overflow;
    const previousOverscroll = body.style.overscrollBehavior;

    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";

    return () => {
      body.style.overflow = previousOverflow;
      body.style.overscrollBehavior = previousOverscroll;
    };
  }, [isMaximized]);

  const resetZoom = () => {
    if (expanded) {
      autoFitRef.current = true;
      applyFit();
      return;
    }

    changeZoom(1);
  };

  const toggleFullscreen = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;

    const restore = () => {
      expandedRef.current = false;
      setIsMaximized(false);
      updateState({ zoom: 1 });
    };

    if (document.fullscreenElement === root) {
      void document.exitFullscreen().catch(() => {});
      return;
    }

    if (isMaximized) {
      restore();
      return;
    }

    const maximize = () => {
      expandedRef.current = true;
      autoFitRef.current = true;
      setIsMaximized(true);
      applyFit();
    };

    const request = root.requestFullscreen?.bind(root);
    if (!request) {
      maximize();
      return;
    }

    void request().catch(maximize);
  }, [applyFit, isMaximized, updateState]);

  const padding = expanded ? EXPANDED_PADDING : VIEWER_PADDING;
  const measured = containerSize.width > 0 && containerSize.height > 0;
  const pageWidth = Math.max(
    1,
    Math.min(containerSize.width - padding, MAX_PAGE_WIDTH)
  );
  const pageReady =
    renderedPage.fileUrl === fileUrl && renderedPage.page === state.page;
  const pageFailed =
    pageError?.fileUrl === fileUrl && pageError.page === state.page;
  const canvasRatio = pageRatio > 0 ? pageRatio : FALLBACK_PAGE_RATIO;
  const canvasWidth = pageWidth * state.zoom;
  const devicePixelRatio = resolveCanvasPixelRatio(
    canvasWidth,
    canvasWidth * canvasRatio
  );

  return (
    <div
      ref={rootRef}
      className={cn(
        "flex min-h-0 flex-col bg-black",
        isMaximized
          ? "fixed inset-x-0 top-0 z-50 h-dvh w-full"
          : "h-full w-full"
      )}
    >
      <PdfToolbar
        page={state.page}
        pageCount={state.pageCount}
        zoom={state.zoom}
        expanded={expanded}
        onPrevious={() => changePage(-1)}
        onNext={() => changePage(1)}
        onGoToPage={goToPage}
        onZoomOut={() => changeZoom(state.zoom - 0.25)}
        onZoomIn={() => changeZoom(state.zoom + 0.25)}
        onResetZoom={resetZoom}
        onToggleFullscreen={toggleFullscreen}
      />

      <Document
        key={`${fileUrl}:${reloadToken}`}
        file={fileUrl}
        options={documentOptions}
        className="flex min-h-0 flex-1 flex-col md:flex-row justify-center"
        loading={
          <div className="flex h-full text-white">
            <span className="w-full text-center m-auto">
              {TEXT.media.pdfLoading}
            </span>
          </div>
        }
        error={
          <div
            className="flex flex-1 h-full flex-col items-center justify-center gap-2 text-sm text-white/75"
            role="alert"
          >
            <span>{TEXT.media.pdfLoadError}</span>
            <Button
              variant="link"
              size="xs"
              className="text-white hover:text-white/80"
              onClick={() => setReloadToken((value) => value + 1)}
            >
              <Icon name="refresh" /> <span className="max-[801px]:hidden">{TEXT.common.retry}</span>
            </Button>
          </div>
        }
        onLoadError={() => {
          setPageError(null);
          setRenderedPage({ fileUrl: "", page: 0 });
        }}
        onLoadSuccess={handleDocumentLoad}
        suspense={false}
      >
        <div
          ref={containerRef}
          aria-busy={!pageReady}
          className={cn(
            "order-1 flex min-h-0 flex-1 overflow-auto overscroll-x-contain md:order-2",
            expanded ? "p-2" : "p-4"
          )}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {!measured ? (
            <div className="m-auto text-sm text-white/75">
              {TEXT.media.pdfLoading}
            </div>
          ) : (
            <div className="m-auto">
              <div
                className="relative m-auto flex items-center justify-center"
                style={
                  pageRatio > 0
                    ? {
                        width: pageWidth * state.zoom,
                        height: pageWidth * state.zoom * pageRatio,
                      }
                    : undefined
                }
              >
                <Page
                  key={`${state.page}:${pageRetry}`}
                  pageNumber={state.page}
                  width={pageWidth}
                  scale={state.zoom}
                  devicePixelRatio={devicePixelRatio}
                  renderTextLayer
                  renderAnnotationLayer={false}
                  onLoadSuccess={handlePageLoad}
                  onRenderSuccess={handlePageRender}
                  onRenderError={() =>
                    setPageError({ fileUrl, page: state.page })
                  }
                  loading={null}
                  suspense={false}
                  canvasBackground="#ffffff"
                  aria-label={`${fileName}, ${TEXT.media.pdfPage} ${state.page}`}
                />
                {pageFailed ? (
                  <div
                    className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-white/75"
                    role="alert"
                  >
                    <span>{TEXT.media.pdfPageError}</span>
                    <Button
                      variant="link"
                      size="xs"
                      className="text-white hover:text-white/80"
                      onClick={() => {
                        setPageError(null);
                        setPageRetry((value) => value + 1);
                      }}
                    >
                      <Icon name="refresh" /> <span className="max-[801px]:hidden">{TEXT.common.retry}</span>
                    </Button>
                  </div>
                ) : !pageReady ? (
                  <div className="absolute inset-0 flex items-center justify-center text-sm text-white/75">
                    {TEXT.media.pdfLoading}
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>

        <PdfThumbnailList
          pageCount={state.pageCount}
          currentPage={state.page}
          filePath={filePath}
          version={version}
          onSelect={goToPage}
        />
      </Document>
    </div>
  );
}
