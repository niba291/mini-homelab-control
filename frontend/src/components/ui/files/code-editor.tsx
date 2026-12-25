"use client";

import { useEffect, useRef } from "react";
import { basicSetup, EditorView } from "codemirror";
import { Compartment, EditorState } from "@codemirror/state";
import { indentWithTab } from "@codemirror/commands";
import { keymap } from "@codemirror/view";
import { HighlightStyle, LanguageDescription, syntaxHighlighting } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { tags as t } from "@lezer/highlight";

const vscodeHighlight = HighlightStyle.define([
  { tag: t.comment, color: "#6a9955", fontStyle: "italic" },
  { tag: t.keyword, color: "#569cd6" },
  { tag: t.controlKeyword, color: "#c586c0" },
  { tag: t.operatorKeyword, color: "#c586c0" },
  { tag: t.string, color: "#ce9178" },
  { tag: t.regexp, color: "#d16969" },
  { tag: t.escape, color: "#d7ba7d" },
  { tag: t.number, color: "#b5cea8" },
  { tag: t.bool, color: "#569cd6" },
  { tag: t.null, color: "#569cd6" },
  { tag: t.atom, color: "#569cd6" },
  { tag: t.variableName, color: "#d4d4d4" },
  { tag: t.propertyName, color: "#9cdcfe" },
  { tag: t.typeName, color: "#4ec9b0" },
  { tag: t.className, color: "#4ec9b0" },
  { tag: t.function(t.variableName), color: "#dcdcaa" },
  { tag: t.function(t.propertyName), color: "#dcdcaa" },
  { tag: t.tagName, color: "#569cd6" },
  { tag: t.attributeName, color: "#9cdcfe" },
  { tag: t.meta, color: "#dcdcaa" },
  { tag: t.operator, color: "#d4d4d4" },
  { tag: t.heading, color: "#569cd6", fontWeight: "bold" },
  { tag: t.strong, fontWeight: "bold" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.link, color: "#569cd6" },
  { tag: t.invalid, color: "#f44747" },
]);

const vscodeTheme = EditorView.theme(
  {
    "&": {
      height: "100%",
      backgroundColor: "#1e1e1e",
      color: "#d4d4d4",
    },
    ".cm-scroller": {
      fontFamily:
        "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      fontSize: "13px",
      lineHeight: "1.55",
    },
    ".cm-gutters": {
      backgroundColor: "#1e1e1e",
      color: "#858585",
      border: "none",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "#2a2d2e",
      color: "#c6c6c6",
    },
    ".cm-activeLine": {
      backgroundColor: "#2a2d2e",
    },
    ".cm-cursor": {
      borderLeftColor: "#aeafad",
    },
    ".cm-selectionBackground": {
      backgroundColor: "#264f78 !important",
    },
    ".cm-matchingBracket": {
      backgroundColor: "#173a5e",
      color: "#d4d4d4",
    },
    ".cm-focused": {
      outline: "none",
    },
  },
  { dark: true }
);

interface CodeEditorProps {
  value: string;
  filename: string;
  onChange: (value: string) => void;
}

export default function CodeEditor({ value, filename, onChange }: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const valueRef = useRef(value);
  const compartmentRef = useRef<Compartment | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const compartment = new Compartment();
    compartmentRef.current = compartment;
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: valueRef.current,
        extensions: [
          basicSetup,
          syntaxHighlighting(vscodeHighlight),
          compartment.of([]),
          keymap.of([indentWithTab]),
          EditorView.lineWrapping,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
          vscodeTheme,
        ],
      }),
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      if (viewRef.current === view) viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    const compartment = compartmentRef.current;
    if (!view || !compartment) return;
    const description = LanguageDescription.matchFilename(languages, filename);
    if (!description) return;
    let cancelled = false;
    description
      .load()
      .then((support) => {
        if (!cancelled && viewRef.current === view) {
          view.dispatch({ effects: compartment.reconfigure(support) });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [filename]);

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
