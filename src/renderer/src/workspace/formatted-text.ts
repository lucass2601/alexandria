import { RangeSet, type EditorState, type Range } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView, type WidgetType } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { formattingOf } from './formatting';

/**
 * A piece of a note shown outside the lines of the editor, e.g. in the cell of a grid: its Markdown
 * and how it appears formatted. The positions count from the start of the piece, so that it stays
 * the same when it moves within the note.
 */
export interface FormattedText {
  readonly markdown: string;
  readonly formatting: DecorationSet;
}

export const noText: FormattedText = { markdown: '', formatting: Decoration.none };

/**
 * The text of a table cell, formatted by the same rules as the lines of the note. Besides, `\|` is
 * a `|` that does not end the cell, even in code: its backslash is hidden.
 */
export function cellText(cell: SyntaxNode, state: EditorState): FormattedText {
  const markdown = state.sliceDoc(cell.from, cell.to);
  const formatting: Range<Decoration>[] = [];
  cell.cursor().iterate((node) => {
    for (const { from, to, value } of formattingOf(node, state, () => false)) {
      formatting.push(value.range(from - cell.from, to - cell.from));
    }
  });
  // Characters after a backslash in pairs, so that the second one of `\\` escapes nothing.
  for (const { 0: escape, index } of markdown.matchAll(/\\./g)) {
    if (escape === '\\|') formatting.push(Decoration.replace({}).range(index, index + 1));
  }
  return { markdown, formatting: Decoration.set(formatting, true) };
}

/** Whether two pieces look the same. */
export function looksSame(one: FormattedText, other: FormattedText): boolean {
  return one.markdown === other.markdown && RangeSet.eq([one.formatting], [other.formatting]);
}

/** A mark around text on the page, and the decoration it shows. */
interface OpenMark {
  readonly mark: Decoration;
  readonly element: HTMLElement;
}

/** Creates the elements that show a piece, as CodeMirror creates them for a line. */
export function elementsOf({ markdown, formatting }: FormattedText, view: EditorView): Node {
  const shown = document.createDocumentFragment();
  // The marks around the text shown last, the outermost first. A mark goes on over hidden
  // characters: `a \| b` in code is one element.
  let open: readonly OpenMark[] = [];
  RangeSet.spans([formatting], 0, markdown.length, {
    span(from, to, active) {
      within(active).append(markdown.slice(from, to));
    },
    point(_from, _to, replaced, active) {
      const { widget } = replaced.spec as { widget?: WidgetType };
      if (widget !== undefined) within(active).append(widget.toDOM(view));
    },
  });
  return shown;

  /** The element that shows what is inside the marks, given the innermost first. */
  function within(active: readonly Decoration[]): Node & ParentNode {
    const marks = [...active].reverse();
    const firstNew = marks.findIndex((mark, depth) => open[depth]?.mark !== mark);
    const stillOpen = open.slice(0, firstNew === -1 ? marks.length : firstNew);
    for (const mark of marks.slice(stillOpen.length)) {
      const parent = stillOpen.at(-1)?.element ?? shown;
      stillOpen.push({ mark, element: parent.appendChild(elementFor(mark)) });
    }
    open = stillOpen;
    return open.at(-1)?.element ?? shown;
  }
}

/** An empty element that shows the text in it as the mark says. */
function elementFor(mark: Decoration): HTMLElement {
  const { class: className, attributes } = mark.spec as {
    class: string;
    attributes?: Readonly<Record<string, string>>;
  };
  const element = document.createElement('span');
  element.className = className;
  for (const [name, value] of Object.entries(attributes ?? {})) element.setAttribute(name, value);
  return element;
}
