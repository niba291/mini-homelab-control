"use client";

import { useEffect, useRef } from "react";
import { basicSetup, EditorView } from "codemirror";
import { EditorState } from "@codemirror/state";
import { indentWithTab } from "@codemirror/commands";
import { keymap } from "@codemirror/view";
import { resolveTheme } from "@/config/settings";
import { useSettings } from "@/hooks/use-settings";

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
}

export default function CodeEditor({ value, onChange }: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const { settings } = useSettings();
  const dark = resolveTheme(settings.theme) === "dark";

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: valueRef.current,
        extensions: [
          basicSetup,
          keymap.of([indentWithTab]),
          EditorView.lineWrapping,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
          EditorView.theme(
            {
              "&": {
                height: "100%",
                backgroundColor: dark ? "#18181b" : "#ffffff",
                color: dark ? "#e4e4e7" : "#18181b",
              },
              ".cm-scroller": {
                fontFamily:
                  "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
                fontSize: "13px",
                lineHeight: "1.55",
              },
              ".cm-gutters": {
                backgroundColor: dark ? "#18181b" : "#f4f4f5",
                color: dark ? "#71717a" : "#a1a1aa",
                border: "none",
              },
              ".cm-activeLineGutter": {
                backgroundColor: dark ? "#27272a" : "#e4e4e7",
              },
              ".cm-activeLine": {
                backgroundColor: dark ? "#27272a" : "#f4f4f5",
              },
              ".cm-cursor": {
                borderLeftColor: dark ? "#60a5fa" : "#2563eb",
              },
              ".cm-focused": {
                outline: "none",
              },
            },
            { dark }
          ),
        ],
      }),
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      if (viewRef.current === view) viewRef.current = null;
    };
  }, [dark]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  return <div ref={hostRef} className="h-full w-full overflow-hidden" />;
}
