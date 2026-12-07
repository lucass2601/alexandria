import { history, historyKeymap, defaultKeymap, insertNewline } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import {
  Annotation,
  Compartment,
  EditorState,
  Transaction,
  type ChangeSpec,
  type Extension,
} from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react';
import { imageDisplay, linkOpening, livePreview, type ImageDisplay } from './live-preview';

/** What the workspace can do with the editor besides giving it content. */
export interface NoteEditorHandle {
  focus: () => void;
}

interface Props {
  /**
   * What the editor shows. A content that differs from the reader's input (a reload or another
   * version of the note) replaces the shown text; the reader's undo history does not start anew.
   * A different note needs a new editor (React `key`), so that undo never leads into another note.
   */
  content: string;
  /** Shown to be read and copied, but not changed. */
  readOnly?: boolean;
  /**
   * How the images the note embeds show; a new function shows them anew (e.g. after a file
   * changed). Without it, images stay Markdown.
   */
  showImage?: (destination: string) => ImageDisplay;
  /** The reader changed the text; never called for changes of `content`. */
  onChange?: (content: string) => void;
  /**
   * The reader opened a link with Ctrl+click (Cmd+click on macOS); called with its destination as
   * the Markdown writes it. Without it, links open nothing.
   */
  onOpenLink?: (destination: string) => void;
  ref?: Ref<NoteEditorHandle>;
}

/** Marks a transaction that shows a new `content`, not the reader's input. */
const contentFromOutside = Annotation.define<boolean>();

/**
 * The editor of a note (ADR 0014): CodeMirror 6 on the Markdown text itself. What it shows is
 * always exactly what is saved: it never reformats the note, neither when opening nor when saving.
 */
export function NoteEditor({
  content,
  readOnly = false,
  showImage,
  onChange,
  onOpenLink,
  ref,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(undefined);
  // Where `showImage` goes in the editor, so that a new one replaces it without a new editor.
  const images = useRef(new Compartment());
  // The latest props for the editor's callbacks and for creating it, without recreating it.
  const latest = useRef({ content, showImage, onChange, onOpenLink });
  useLayoutEffect(() => {
    latest.current = { content, showImage, onChange, onOpenLink };
  });

  useImperativeHandle(ref, () => ({ focus: () => view.current?.focus() }), []);

  useEffect(() => {
    const parent = host.current;
    if (parent === null) return;
    const created = new EditorView({
      parent,
      state: EditorState.create({
        doc: latest.current.content,
        extensions: [
          noteEditing(readOnly),
          images.current.of(imagesShown(latest.current.showImage)),
          linkOpening.of((destination) => {
            latest.current.onOpenLink?.(destination);
          }),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            if (update.transactions.some((change) => change.annotation(contentFromOutside))) return;
            latest.current.onChange?.(update.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = created;
    return () => {
      created.destroy();
      view.current = undefined;
    };
  }, [readOnly]);

  useEffect(() => {
    const shown = view.current;
    if (shown === undefined) return;
    const changes = changesBetween(shown.state.doc.toString(), content);
    if (changes === undefined) return;
    shown.dispatch({
      changes,
      annotations: [contentFromOutside.of(true), Transaction.addToHistory.of(false)],
    });
  }, [content]);

  useEffect(() => {
    view.current?.dispatch({ effects: images.current.reconfigure(imagesShown(showImage)) });
  }, [showImage]);

  return <div className="editor" ref={host} />;
}

function imagesShown(showImage: ((destination: string) => ImageDisplay) | undefined): Extension {
  return showImage === undefined ? [] : imageDisplay.of(showImage);
}

/** How the editor edits a note: Markdown as typed, nothing added or reformatted. */
function noteEditing(readOnly: boolean): Extension {
  return [
    // Only `\n` ends a line: a `\r` from Windows stays in the text instead of being rewritten.
    EditorState.lineSeparator.of('\n'),
    markdown({ base: markdownLanguage, addKeymap: false }),
    livePreview(),
    history(),
    // Enter inserts a line break and nothing else: no list markers continued, no indentation.
    keymap.of([{ key: 'Enter', run: insertNewline, shift: insertNewline }]),
    keymap.of([...historyKeymap, ...defaultKeymap]),
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({
      'aria-label': 'Notiz',
      spellcheck: 'false',
      ...(readOnly ? { 'aria-readonly': 'true' } : {}),
    }),
    EditorState.readOnly.of(readOnly),
  ];
}

/**
 * The change that turns `shown` into `wanted`: only the part between what both share at the
 * start and at the end, so that the reader's cursor stays where it is. `undefined` if equal.
 */
function changesBetween(shown: string, wanted: string): ChangeSpec | undefined {
  if (shown === wanted) return undefined;
  let from = 0;
  const shorter = Math.min(shown.length, wanted.length);
  while (from < shorter && shown[from] === wanted[from]) from++;
  let fromEnd = 0;
  while (
    fromEnd < shorter - from &&
    shown[shown.length - 1 - fromEnd] === wanted[wanted.length - 1 - fromEnd]
  ) {
    fromEnd++;
  }
  return {
    from,
    to: shown.length - fromEnd,
    insert: wanted.slice(from, wanted.length - fromEnd),
  };
}
