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
import type { NoteImageData } from '../../../shared/api';
import { imageExtensionOfType } from '../../../shared/note-images';
import { imageDisplay, type ImageDisplay } from './formatting';
import { linkOpening, livePreview } from './live-preview';
import { tablesWithSpaceAtLineEnds } from './table-syntax';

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
  /**
   * The reader pasted an image with no text beside it in the clipboard, e.g. a screenshot. Resolves
   * to the Markdown that goes on a line of its own where the cursor is then, as one input the
   * reader can undo; `undefined` to insert nothing. Without it, pasting an image inserts nothing.
   */
  onPasteImage?: (image: NoteImageData) => Promise<string | undefined>;
  /**
   * The reader dropped files on the editor, e.g. from the file explorer. Resolves to the Markdown
   * for each file that went in, in order; each goes on a line of its own where the files were
   * dropped, all together as one input the reader can undo. Without it, dropping files inserts
   * nothing.
   */
  onDropFiles?: (files: readonly File[]) => Promise<string[]>;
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
  onPasteImage,
  onDropFiles,
  ref,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(undefined);
  // Where `showImage` goes in the editor, so that a new one replaces it without a new editor.
  const images = useRef(new Compartment());
  // The latest props for the editor's callbacks and for creating it, without recreating it.
  const latest = useRef({ content, showImage, onChange, onOpenLink, onPasteImage, onDropFiles });
  useLayoutEffect(() => {
    latest.current = { content, showImage, onChange, onOpenLink, onPasteImage, onDropFiles };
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
          EditorView.domEventHandlers({
            paste(event, pastedInto) {
              const { onPasteImage: pasteImage } = latest.current;
              if (pasteImage === undefined || pastedInto.state.readOnly) return false;
              const image = imageAlone(event.clipboardData);
              // Anything else is pasted as CodeMirror does it: text as plain text.
              if (image === undefined) return false;
              event.preventDefault();
              void image
                .then(pasteImage)
                .then((markdown) => {
                  // The editor may be gone, e.g. because another note opened meanwhile.
                  if (markdown !== undefined && view.current === pastedInto) {
                    insertOnOwnLine(pastedInto, markdown);
                  }
                })
                .catch((error: unknown) => {
                  console.error('Pasting an image failed:', error);
                });
              return true;
            },
            drop(event, droppedOn) {
              const files = [...(event.dataTransfer?.files ?? [])];
              // Anything else, e.g. text dragged within the note, CodeMirror moves as it does.
              if (files.length === 0) return false;
              // Never as CodeMirror would do it: it inserts the content of files as text.
              event.preventDefault();
              const { onDropFiles: dropFiles } = latest.current;
              if (dropFiles === undefined || droppedOn.state.readOnly) return true;
              // The cursor goes where the files were dropped; the Markdown goes where it is then.
              const at = droppedOn.posAtCoords({ x: event.clientX, y: event.clientY });
              if (at !== null) droppedOn.dispatch({ selection: { anchor: at } });
              droppedOn.focus();
              void dropFiles(files)
                .then((markdown) => {
                  // The editor may be gone, e.g. because another note opened meanwhile.
                  if (markdown.length > 0 && view.current === droppedOn) {
                    insertOnOwnLine(droppedOn, markdown.join('\n'));
                  }
                })
                .catch((error: unknown) => {
                  console.error('Dropping files failed:', error);
                });
              return true;
            },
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

/**
 * The image in the clipboard data of a paste, as a note can show it, if there is no text beside it:
 * text always goes first, e.g. when copying from a web page holds both. `undefined` otherwise.
 */
function imageAlone(data: DataTransfer | null): Promise<NoteImageData> | undefined {
  if (data?.getData('text/plain') !== '') return undefined;
  for (const item of data.items) {
    const extension = imageExtensionOfType(item.type);
    const file = item.kind === 'file' && extension !== undefined ? item.getAsFile() : null;
    if (extension !== undefined && file !== null) {
      return file.arrayBuffer().then((bytes) => ({ content: new Uint8Array(bytes), extension }));
    }
  }
  return undefined;
}

/**
 * Inserts text on a line of its own in place of the selection, as one input the reader can undo;
 * text of several lines stays together. The cursor goes to the start of the line after it, a new
 * empty one at the end of the note, so that the live preview shows what the text embeds at once.
 */
function insertOnOwnLine(view: EditorView, text: string): void {
  const { doc, selection } = view.state;
  const { from, to } = selection.main;
  const before = from === doc.lineAt(from).from ? '' : '\n';
  const lineAfter = to === doc.lineAt(to).to && doc.lineAt(to).number < doc.lines;
  // A line that follows anyway needs no line break of its own.
  const insert = lineAfter ? `${before}${text}` : `${before}${text}\n`;
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length + (lineAfter ? 1 : 0) },
    scrollIntoView: true,
    userEvent: 'input.paste',
  });
}

function imagesShown(showImage: ((destination: string) => ImageDisplay) | undefined): Extension {
  return showImage === undefined ? [] : imageDisplay.of(showImage);
}

/** How the editor edits a note: Markdown as typed, nothing added or reformatted. */
function noteEditing(readOnly: boolean): Extension {
  return [
    // Only `\n` ends a line: a `\r` from Windows stays in the text instead of being rewritten.
    EditorState.lineSeparator.of('\n'),
    markdown({
      base: markdownLanguage,
      extensions: tablesWithSpaceAtLineEnds,
      addKeymap: false,
    }),
    livePreview(),
    history(),
    // Enter inserts a line break and nothing else: no list markers continued, no indentation.
    keymap.of([{ key: 'Enter', run: insertNewline, shift: insertNewline }]),
    keymap.of([...historyKeymap, ...defaultKeymap]),
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({
      'aria-label': 'Notiz',
      // The one field of the app whose spelling is checked (index.html), if the reader turned the
      // spellcheck on; code and link addresses are left out (live-preview.ts).
      spellcheck: 'true',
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
