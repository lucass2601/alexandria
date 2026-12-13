import { syntaxTree } from '@codemirror/language';
import { StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { cellText, elementsOf, looksSame, noText, type FormattedText } from './formatted-text';
import { imageDisplay } from './formatting';
import { hasEditorFocus, writingIn } from './writing-in';

type Alignment = 'left' | 'center' | 'right';

/** A cell as the grid shows it, and where its text ends in the note. */
interface Cell {
  readonly text: FormattedText;
  /**
   * Where the reader goes on writing in the cell: the end of its text in the Markdown, or the end
   * of the row, before any space after it, if the row does not have this cell. Counts from the
   * start of what the grid replaces, so that it stays right when the table moves within the note.
   */
  readonly end: number;
}

/** A table as the grid shows it: every row has one cell for each column. */
interface Table {
  /** One for each column. */
  alignments: readonly Alignment[];
  header: readonly Cell[];
  rows: readonly (readonly Cell[])[];
}

/**
 * Shows the tables of the note (GitHub's variant of Markdown) as grids, each in place of all its
 * lines, unless the reader is writing in one: then it is its Markdown as a whole.
 *
 * Its own state field beside the rest of the live preview, since CodeMirror lets only the state of
 * the editor replace line breaks, not a view plugin.
 */
export function tableGrids(): Extension {
  return StateField.define<DecorationSet>({
    create: gridsOf,
    update(grids, transaction) {
      const { startState, state } = transaction;
      return transaction.docChanged ||
        transaction.selection !== undefined ||
        hasEditorFocus(startState) !== hasEditorFocus(state) ||
        syntaxTree(startState) !== syntaxTree(state) ||
        startState.facet(imageDisplay) !== state.facet(imageDisplay)
        ? gridsOf(state)
        : grids;
    },
    provide: (field) => EditorView.decorations.from(field),
  });
}

/** The elements a table can be in. */
const tableContainers: ReadonlySet<string> = new Set([
  'Document',
  'Blockquote',
  'BulletList',
  'OrderedList',
  'ListItem',
]);

function gridsOf(state: EditorState): DecorationSet {
  const grids: Range<Decoration>[] = [];
  const isWritingIn = writingIn(state);
  syntaxTree(state).iterate({
    enter(node) {
      if (node.name === 'Table' && !isWritingIn(node.from, node.to)) {
        const from = withIndentation(state, node.from);
        const { to } = state.doc.lineAt(node.to);
        const widget = new GridWidget(tableOf(node.node, state, from), state.sliceDoc(from, to));
        grids.push(Decoration.replace({ widget }).range(from, to));
      }
      return tableContainers.has(node.name);
    },
  });
  return Decoration.set(grids);
}

/** The start of the line if only spaces are before the position, else the position itself. */
function withIndentation(state: EditorState, position: number): number {
  const { from } = state.doc.lineAt(position);
  return state.sliceDoc(from, position).trim() === '' ? from : position;
}

/**
 * Reads a table from its element. The header says how many columns there are: shorter rows are
 * filled up with empty cells, and further cells of longer rows are left out, as on GitHub. The grid
 * replaces the note from `start` on.
 */
function tableOf(element: SyntaxNode, state: EditorState, start: number): Table {
  const header = element.getChild('TableHeader');
  const delimiterRow = element.getChild('TableDelimiter');
  const headerCells = header === null ? [] : cellsOf(header, state, start);
  const alignments =
    delimiterRow === null ? [] : alignmentsOf(state.sliceDoc(delimiterRow.from, delimiterRow.to));
  return {
    alignments: headerCells.map((_, column) => alignments[column] ?? 'left'),
    header: headerCells,
    rows: element.getChildren('TableRow').map((row) => {
      const cells = cellsOf(row, state, start);
      const missing: Cell = { text: noText, end: row.to - start };
      return headerCells.map((_, column) => cells[column] ?? missing);
    }),
  };
}

/** The alignments a delimiter row gives, e.g. `|:---|---:|`. */
function alignmentsOf(delimiterRow: string): Alignment[] {
  return Array.from(delimiterRow.matchAll(/:?-+:?/g), ([delimiter]) => {
    if (!delimiter.endsWith(':')) return 'left';
    return delimiter.startsWith(':') ? 'center' : 'right';
  });
}

/**
 * The cells a row has in the Markdown. The syntax tree has no element for an empty cell: it is only
 * the gap between two `|`. The grid replaces the note from `start` on.
 */
function cellsOf(row: SyntaxNode, state: EditorState, start: number): Cell[] {
  const cells: Cell[] = [];
  // The end of the last `|` if no cell came after it yet. A `|` at the start of the row ends none.
  let gapStart: number | undefined;
  for (let child = row.firstChild; child !== null; child = child.nextSibling) {
    if (child.name === 'TableCell') {
      cells.push({ text: cellText(child, state), end: child.to - start });
      gapStart = undefined;
    } else if (child.name === 'TableDelimiter') {
      if (gapStart !== undefined) {
        // The space after the `|` sets off the text the reader writes there.
        const spaceAfter = state.sliceDoc(gapStart, gapStart + 1) === ' ' ? 1 : 0;
        cells.push({ text: noText, end: gapStart + spaceAfter - start });
      }
      gapStart = child.to;
    }
  }
  return cells;
}

/** A table as a grid with a header, scrolling sideways on its own if it is wider than the editor. */
class GridWidget extends WidgetType {
  constructor(
    readonly table: Table,
    readonly markdown: string,
  ) {
    super();
  }

  override eq(other: GridWidget): boolean {
    // The same Markdown is the same table, but its cells may look different, e.g. show a new image.
    if (other.markdown !== this.markdown) return false;
    const otherTexts = other.texts();
    return this.texts().every((text, index) => looksSame(text, otherTexts[index] ?? noText));
  }

  private texts(): FormattedText[] {
    return [this.table.header, ...this.table.rows].flat().map(({ text }) => text);
  }

  toDOM(view: EditorView): HTMLElement {
    const shown = document.createElement('div');
    shown.className = scrollAreaClass;
    // The reader cannot type in the grid; its Markdown is checked once they write in it.
    shown.spellcheck = false;
    const grid = shown.appendChild(document.createElement('table'));
    const { header, rows } = this.table;
    grid.createTHead().append(this.row('th', header, view));
    grid.createTBody().append(...rows.map((row) => this.row('td', row, view)));
    return shown;
  }

  private row(cellName: 'th' | 'td', cells: readonly Cell[], view: EditorView): HTMLElement {
    const row = document.createElement('tr');
    for (const [column, { text, end }] of cells.entries()) {
      const cell = row.appendChild(document.createElement(cellName));
      cell.append(elementsOf(text, view));
      cell.style.textAlign = this.table.alignments[column] ?? 'left';
      cell.dataset[cellEndKey] = String(end);
    }
    return row;
  }

  /**
   * The editor gets the clicks on the cells ({@link writeInCellClicked}). It gets nothing else: no
   * click on the scroll bar, and no keys while the scroll area has the focus.
   */
  override ignoreEvent(event: Event): boolean {
    return !(event instanceof MouseEvent) || isScrollArea(event.target);
  }
}

/**
 * Puts the cursor at the end of the text of the cell the reader clicked, so that the Markdown of
 * the table shows and they go on writing there; with Shift, the selection reaches to it.
 */
export function writeInCellClicked(event: MouseEvent, view: EditorView): boolean {
  if (event.button !== 0 || !(event.target instanceof Element)) return false;
  const cell = event.target.closest<HTMLElement>(`.${scrollAreaClass} :is(th, td)`);
  const end = cell?.dataset[cellEndKey];
  if (cell === null || end === undefined) return false;
  event.preventDefault();
  const head = view.posAtDOM(cell) + Number(end);
  const anchor = event.shiftKey ? view.state.selection.main.anchor : head;
  // The focus first: only with it the Markdown shows, whose lines are elsewhere than the cells.
  view.focus();
  view.dispatch({ selection: { anchor, head }, scrollIntoView: true, userEvent: 'select.pointer' });
  return true;
}

/** Where the element of a cell keeps {@link Cell.end}, as a data attribute. */
const cellEndKey = 'textEnd';

const scrollAreaClass = 'cm-preview-table';

/** Whether an event on a grid happened on its scroll area itself, i.e. the scroll bar. */
function isScrollArea(target: EventTarget | null): boolean {
  return target instanceof Element && target.classList.contains(scrollAreaClass);
}
