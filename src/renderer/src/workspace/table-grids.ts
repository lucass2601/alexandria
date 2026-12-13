import { syntaxTree } from '@codemirror/language';
import { StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { cellText, elementsOf, looksSame, noText, type FormattedText } from './formatted-text';
import { imageDisplay } from './formatting';
import { hasEditorFocus, writingIn } from './writing-in';

type Alignment = 'left' | 'center' | 'right';

/** A table as the grid shows it: every row has one cell for each column. */
interface Table {
  /** One for each column. */
  alignments: readonly Alignment[];
  header: readonly FormattedText[];
  rows: readonly (readonly FormattedText[])[];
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
        const widget = new GridWidget(tableOf(node.node, state), state.sliceDoc(from, to));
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
 * filled up with empty cells, and further cells of longer rows are left out, as on GitHub.
 */
function tableOf(element: SyntaxNode, state: EditorState): Table {
  const header = element.getChild('TableHeader');
  const delimiterRow = element.getChild('TableDelimiter');
  const headerCells = header === null ? [] : cellsOf(header, state);
  const alignments =
    delimiterRow === null ? [] : alignmentsOf(state.sliceDoc(delimiterRow.from, delimiterRow.to));
  return {
    alignments: headerCells.map((_, column) => alignments[column] ?? 'left'),
    header: headerCells,
    rows: element.getChildren('TableRow').map((row) => {
      const cells = cellsOf(row, state);
      return headerCells.map((_, column) => cells[column] ?? noText);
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
 * The text of the cells of a row. The syntax tree has no element for an empty cell: it is only
 * the gap between two `|`.
 */
function cellsOf(row: SyntaxNode, state: EditorState): FormattedText[] {
  const cells: FormattedText[] = [];
  // Whether the cell after the last `|` is missing yet. A `|` at the start of the row ends no cell.
  let cellMissing = false;
  for (let child = row.firstChild; child !== null; child = child.nextSibling) {
    if (child.name === 'TableCell') {
      cells.push(cellText(child, state));
      cellMissing = false;
    } else if (child.name === 'TableDelimiter') {
      if (cellMissing) cells.push(noText);
      cellMissing = true;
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
    const otherCells = other.cells();
    return this.cells().every((cell, index) => looksSame(cell, otherCells[index] ?? noText));
  }

  private cells(): FormattedText[] {
    return [this.table.header, ...this.table.rows].flat();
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

  private row(
    cellName: 'th' | 'td',
    cells: readonly FormattedText[],
    view: EditorView,
  ): HTMLElement {
    const row = document.createElement('tr');
    for (const [column, text] of cells.entries()) {
      const cell = row.appendChild(document.createElement(cellName));
      cell.append(elementsOf(text, view));
      cell.style.textAlign = this.table.alignments[column] ?? 'left';
    }
    return row;
  }

  /**
   * A click on the grid puts the cursor there, so that its Markdown shows. The editor gets nothing
   * else: no click on the scroll bar, and no keys while the scroll area has the focus.
   */
  override ignoreEvent(event: Event): boolean {
    return !(event instanceof MouseEvent) || isScrollArea(event.target);
  }
}

const scrollAreaClass = 'cm-preview-table';

/** Whether an event on a grid happened on its scroll area itself, i.e. the scroll bar. */
function isScrollArea(target: EventTarget | null): boolean {
  return target instanceof Element && target.classList.contains(scrollAreaClass);
}
