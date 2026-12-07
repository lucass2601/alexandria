import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension, Range } from '@codemirror/state';
import {
  Decoration,
  ViewPlugin,
  type DecorationSet,
  type EditorView,
  type ViewUpdate,
} from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

/**
 * What the live preview can do to show one Markdown element (ADR 0014). It only changes how the
 * text looks: the text in the editor stays the Markdown, character for character.
 */
interface ElementPreview {
  /** Shows the text from `from` to `to` with a CSS class. */
  style(from: number, to: number, className: string): void;
  /** Gives every line from the one at `from` to the one at `to` a CSS class. */
  styleLines(from: number, to: number, className: string): void;
  /**
   * Hides Markdown characters, unless the reader is writing in the element: while the editor
   * has the focus and the cursor or the selection is on one of the element's lines. So the
   * characters of a block spanning several lines show as long as the reader writes in it.
   */
  conceal(from: number, to: number): void;
}

/** Shows one kind of Markdown element, named as in the syntax tree of `@lezer/markdown`. */
type ShowElement = (element: SyntaxNode, preview: ElementPreview, state: EditorState) => void;

/**
 * The elements the live preview shows formatted. Everything else stays as it is in the file,
 * e.g. tables.
 */
const shownElements: Readonly<Record<string, ShowElement>> = {
  ATXHeading1: atxHeading(1),
  ATXHeading2: atxHeading(2),
  ATXHeading3: atxHeading(3),
  ATXHeading4: atxHeading(4),
  ATXHeading5: atxHeading(5),
  ATXHeading6: atxHeading(6),
  SetextHeading1: setextHeading(1),
  SetextHeading2: setextHeading(2),
  StrongEmphasis: inlineFormatting('cm-preview-strong', 'EmphasisMark'),
  Emphasis: inlineFormatting('cm-preview-emphasis', 'EmphasisMark'),
  Strikethrough: inlineFormatting('cm-preview-strikethrough', 'StrikethroughMark'),
  InlineCode: inlineFormatting('cm-preview-code', 'CodeMark'),
};

/**
 * The live preview: the note appears formatted while the reader writes it, the Markdown
 * characters only show where the reader writes (ADR 0014).
 */
export function livePreview(): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = previewOf(view);
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.selectionSet ||
          update.focusChanged ||
          update.viewportChanged ||
          syntaxTree(update.startState) !== syntaxTree(update.state)
        ) {
          this.decorations = previewOf(update.view);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}

function previewOf(view: EditorView): DecorationSet {
  const { state } = view;
  const decorations: Range<Decoration>[] = [];
  const isWritingIn = writingIn(view);

  syntaxTree(state).iterate({
    from: view.viewport.from,
    to: view.viewport.to,
    enter(node) {
      const show = shownElements[node.name];
      if (show === undefined) return;
      const element = node.node;
      const concealed = !isWritingIn(element.from, element.to);
      show(
        element,
        {
          style(from, to, className) {
            if (from < to) decorations.push(Decoration.mark({ class: className }).range(from, to));
          },
          styleLines(from, to, className) {
            const line = Decoration.line({ class: className });
            const last = state.doc.lineAt(to).number;
            for (let number = state.doc.lineAt(from).number; number <= last; number++) {
              decorations.push(line.range(state.doc.line(number).from));
            }
          },
          conceal(from, to) {
            if (concealed && from < to) decorations.push(Decoration.replace({}).range(from, to));
          },
        },
        state,
      );
    },
  });
  return Decoration.set(decorations, true);
}

/**
 * Whether the reader is writing in the lines from the one at `from` to the one at `to`: the
 * editor has the focus, and the cursor or the selection touches one of them.
 */
function writingIn(view: EditorView): (from: number, to: number) => boolean {
  if (!view.hasFocus) return () => false;
  const { doc, selection } = view.state;
  return (from, to) => {
    const start = doc.lineAt(from).from;
    const end = doc.lineAt(to).to;
    return selection.ranges.some((range) => range.from <= end && range.to >= start);
  };
}

/** `# Heading`: the line in the size of its level, without `#` and the spaces after it. */
function atxHeading(level: number): ShowElement {
  return (heading, preview, state) => {
    preview.styleLines(heading.from, heading.to, headingClass(level));
    const [opening, ...closing] = heading.getChildren('HeaderMark');
    if (opening === undefined) return;
    const textStart = afterSpaces(state, opening.to, heading.to);
    preview.conceal(opening.from, textStart);
    // A closing sequence, `# Heading #`: hidden with the spaces before it.
    for (const mark of closing) preview.conceal(beforeSpaces(state, mark.from, textStart), mark.to);
  };
}

/**
 * A heading underlined with `===` or `---`: its text in the size of its level. The underline
 * stays visible, since hiding it would leave an empty line.
 */
function setextHeading(level: number): ShowElement {
  return (heading, preview, state) => {
    const underline = heading.getChild('HeaderMark');
    const textEnd = underline === null ? heading.to : state.doc.lineAt(underline.from).from - 1;
    if (textEnd < heading.from) return;
    preview.styleLines(heading.from, textEnd, headingClass(level));
  };
}

/** Formatting within a line, e.g. `**bold**`: styled, with its marks hidden. */
function inlineFormatting(className: string, markName: string): ShowElement {
  return (element, preview) => {
    preview.style(element.from, element.to, className);
    for (const mark of element.getChildren(markName)) preview.conceal(mark.from, mark.to);
  };
}

function headingClass(level: number): string {
  return `cm-preview-heading cm-preview-h${String(level)}`;
}

function afterSpaces(state: EditorState, position: number, limit: number): number {
  let end = position;
  while (end < limit && isSpace(state.sliceDoc(end, end + 1))) end++;
  return end;
}

function beforeSpaces(state: EditorState, position: number, limit: number): number {
  let start = position;
  while (start > limit && isSpace(state.sliceDoc(start - 1, start))) start--;
  return start;
}

function isSpace(character: string): boolean {
  return character === ' ' || character === '\t';
}
