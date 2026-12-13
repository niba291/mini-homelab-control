"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { ENV } from "@/config/env";
import { TEXT } from "@/config/texts";
import {
  parseTerminalControl,
  resizePayload,
  terminalSocketUrl,
} from "@/utils/interactive-terminal";

export type InteractiveTerminalStatus =
  | "connecting"
  | "connected"
  | "closed"
  | "error";

export interface InteractiveTerminalHandle {
  runCommand: (command: string, submit?: boolean) => void;
  interrupt: () => void;
  clearScreen: () => void;
  getSelection: () => string;
  focus: () => void;
  reconnect: () => void;
}

interface UseInteractiveTerminalOptions {
  cwd?: string;
  active: boolean;
}

const TERMINAL_THEME = {
  background: "#09090b",
  foreground: "#e4e4e7",
  cursor: "#60a5fa",
  cursorAccent: "#09090b",
  selectionBackground: "#3f3f46",
  black: "#18181b",
  red: "#f87171",
  green: "#4ade80",
  yellow: "#facc15",
  blue: "#60a5fa",
  magenta: "#c084fc",
  cyan: "#22d3ee",
  white: "#e4e4e7",
  brightBlack: "#71717a",
  brightRed: "#fca5a5",
  brightGreen: "#86efac",
  brightYellow: "#fde047",
  brightBlue: "#93c5fd",
  brightMagenta: "#d8b4fe",
  brightCyan: "#67e8f9",
  brightWhite: "#f4f4f5",
};

export function useInteractiveTerminal({
  cwd,
  active,
}: UseInteractiveTerminalOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const encoderRef = useRef<TextEncoder | null>(null);
  const connectRef = useRef<() => void>(() => {});
  const activeRef = useRef(active);
  const cwdRef = useRef(cwd);

  const [status, setStatus] = useState<InteractiveTerminalStatus>("connecting");
  const [message, setMessage] = useState<string | null>(null);

  const fit = useCallback(() => {
    const terminal = terminalRef.current;
    const fitAddon = fitRef.current;
    const container = containerRef.current;

    if (!terminal || !fitAddon || !container) return;
    if (container.clientWidth === 0 || container.clientHeight === 0) return;

    try {
      fitAddon.fit();
    } catch {
      return;
    }

    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(resizePayload(terminal.cols, terminal.rows));
    }
  }, []);

  const focus = useCallback(() => {
    fit();
    terminalRef.current?.focus();
  }, [fit]);

  const reconnect = useCallback(() => {
    connectRef.current();
  }, []);

  const sendInput = useCallback((data: string) => {
    const socket = socketRef.current;
    const encoder = encoderRef.current;

    if (!socket || !encoder || socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    socket.send(encoder.encode(data));
    return true;
  }, []);

  const runCommand = useCallback(
    (command: string, submit = true) => {
      sendInput(submit ? `${command}\r` : command);
      terminalRef.current?.focus();
    },
    [sendInput]
  );

  const interrupt = useCallback(() => {
    sendInput("\x03");
    terminalRef.current?.focus();
  }, [sendInput]);

  const clearScreen = useCallback(() => {
    terminalRef.current?.clear();
    sendInput("\x0c");
    terminalRef.current?.focus();
  }, [sendInput]);

  const getSelection = useCallback(
    () => terminalRef.current?.getSelection() ?? "",
    []
  );

  const sendKey = useCallback(
    (data: string) => {
      sendInput(data);
      terminalRef.current?.focus();
    },
    [sendInput]
  );

  useEffect(() => {
    activeRef.current = active;
    cwdRef.current = cwd;
  }, [active, cwd]);

  useEffect(() => {
    if (!active) return;
    const frame = window.requestAnimationFrame(() => focus());
    return () => window.cancelAnimationFrame(frame);
  }, [active, focus]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const encoder = new TextEncoder();
    encoderRef.current = encoder;

    const terminal = new Terminal({
      cursorBlink: true,
      fontSize: ENV.terminalFontSize,
      scrollback: ENV.terminalScrollback,
      fontFamily: "monospace",
      theme: TERMINAL_THEME,
    });
    const fitAddon = new FitAddon();

    terminal.loadAddon(fitAddon);
    terminal.open(container);
    terminalRef.current = terminal;
    fitRef.current = fitAddon;

    let disposed = false;
    let generation = 0;
    let socket: WebSocket | null = null;

    const sendData = (data: string) => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(encoder.encode(data));
      }
    };

    const connect = () => {
      if (disposed) return;

      generation += 1;
      const current = generation;

      socket?.close();
      socket = null;

      setMessage(null);
      setStatus("connecting");

      const url = terminalSocketUrl(
        cwdRef.current,
        terminal.cols || 80,
        terminal.rows || 24
      );
      let opened = false;

      const ws = new WebSocket(url);
      ws.binaryType = "arraybuffer";
      socket = ws;
      socketRef.current = ws;

      ws.onopen = () => {
        if (disposed || current !== generation) return;
        opened = true;
        setStatus("connected");
        ws.send(resizePayload(terminal.cols, terminal.rows));
        if (activeRef.current) terminal.focus();
      };

      ws.onmessage = (event) => {
        if (disposed || current !== generation) return;

        if (event.data instanceof ArrayBuffer) {
          terminal.write(new Uint8Array(event.data));
          return;
        }

        if (typeof event.data === "string") {
          const control = parseTerminalControl(event.data);
          if (control?.type === "exit") {
            setStatus("closed");
            setMessage(
              control.signal
                ? `La sesión terminó (${control.signal}).`
                : `La sesión terminó con código ${control.code}.`
            );
          }
        }
      };

      ws.onerror = () => {
        if (disposed || current !== generation) return;
        setStatus("error");
        setMessage(TEXT.terminal.interactiveErrorUrl(new URL(url).origin));
      };

      ws.onclose = () => {
        if (socket === ws) {
          socket = null;
          socketRef.current = null;
        }

        if (disposed || current !== generation) return;

        if (!opened) {
          setStatus("error");
          setMessage(TEXT.terminal.interactiveErrorUrl(new URL(url).origin));
          return;
        }

        setStatus((previous) => (previous === "error" ? "error" : "closed"));
      };
    };

    connectRef.current = connect;

    const dataSubscription = terminal.onData(sendData);
    const resizeSubscription = terminal.onResize(({ cols, rows }) => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(resizePayload(cols, rows));
      }
    });

    const observer = new ResizeObserver(() => {
      if (activeRef.current) fit();
    });
    observer.observe(container);

    fit();
    connect();

    return () => {
      disposed = true;
      generation += 1;
      connectRef.current = () => {};

      dataSubscription.dispose();
      resizeSubscription.dispose();
      observer.disconnect();

      socket?.close();
      socket = null;
      socketRef.current = null;

      terminal.dispose();
      terminalRef.current = null;
      fitRef.current = null;
      encoderRef.current = null;
    };
  }, [fit]);

  return {
    containerRef,
    status,
    message,
    reconnect,
    runCommand,
    interrupt,
    clearScreen,
    getSelection,
    sendKey,
    focus,
  };
}
