import { syntaxTree } from '@codemirror/language';
import { isolateHistory } from '@codemirror/commands';
import { Facet, type EditorState, type Extension, type Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import {
  checkboxClass,
  formattingOf,
  imageDisplay,
  isTicked,
  linkDestinationOf,
} from './formatting';
import { spellcheckExclusions } from './spellcheck-exclusions';
import { tableGrids, writeInCellClicked } from './table-grids';
import { editorFocus, hasEditorFocus, writingIn } from './writing-in';

/**
 * What happens when the reader opens a link of the note: called with its destination, as the
 * Markdown writes it, e.g. `../Teil%201/kapitel-2.md` or `https://example.org`. Without it, links
 * open nothing.
 */
export const linkOpening = Facet.define<
  (destination: string) => void,
  ((destination: string) => void) | undefined
>({
  combine: (openings) => openings[0],
});

/**
 * The live preview: the note appears formatted while the reader writes it, the Markdown
 * characters only show where the reader writes (ADR 0014). A click with Ctrl (Cmd on macOS) on a
 * link opens it through {@link linkOpening}; a plain click only puts the cursor there. A click on a
 * checkbox ticks or clears it, one in a cell of a grid puts the cursor at the end of its text. Code
 * and link addresses are left out of the spellcheck.
 */
export function livePreview(): Extension {
  return [
    editorFocus(),
    formatting(),
    tableGrids(),
    spellcheckExclusions(),
    EditorView.domEventHandlers({
      mousedown: (event, view) =>
        openLinkClicked(event, view) ||
        toggleCheckboxClicked(event, view) ||
        writeInCellClicked(event, view),
      // The text alone says whether a checkbox is ticked: the box never ticks itself.
      click: (event, view) => {
        if (checkboxAt(event, view) === null) return false;
        event.preventDefault();
        return true;
      },
    }),
  ];
}

/** The formatting of the text line by line; the tables have their own way ({@link tableGrids}). */
function formatting(): Extension {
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
          hasEditorFocus(update.startState) !== hasEditorFocus(update.state) ||
          update.viewportChanged ||
          syntaxTree(update.startState) !== syntaxTree(update.state) ||
          update.startState.facet(imageDisplay) !== update.state.facet(imageDisplay)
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
  const isWritingIn = writingIn(state);
  syntaxTree(state).iterate({
    from: view.viewport.from,
    to: view.viewport.to,
    enter(node) {
      // A grid, or its Markdown with all characters as long as the reader writes in it.
      if (node.name === 'Table') return false;
      decorations.push(...formattingOf(node, state, isWritingIn));
      return true;
    },
  });
  return Decoration.set(decorations, true);
}

/**
 * Opens the link the reader clicked with Ctrl (Cmd on macOS), instead of putting the cursor
 * there. Any other click is left to the editor.
 */
function openLinkClicked(event: MouseEvent, view: EditorView): boolean {
  if (event.button !== 0 || !(onMac ? event.metaKey : event.ctrlKey)) return false;
  const open = view.state.facet(linkOpening);
  const destination = event.target instanceof Element ? linkDestinationOf(event.target) : undefined;
  if (open === undefined || destination === undefined) return false;
  event.preventDefault();
  open(destination);
  return true;
}

const onMac = navigator.userAgent.includes('Mac');

/**
 * Ticks or clears the checkbox the reader clicked: `[ ]` becomes `[x]` in the text and the other
 * way round. A change of the text like any input, so it is saved and can be undone, but always a
 * step of its own: Ctrl/Cmd+Z takes back the click, not what was typed just before. The cursor
 * stays where it is, the editor gets the focus so that the reader can undo at once.
 */
function toggleCheckboxClicked(event: MouseEvent, view: EditorView): boolean {
  const box = checkboxAt(event, view);
  if (box === null) return false;
  event.preventDefault();
  if (event.button !== 0 || view.state.readOnly) return true;
  const taskMarker = taskMarkerAt(view.state, view.posAtDOM(box));
  if (taskMarker === undefined) return true;
  view.dispatch({
    changes: {
      from: taskMarker.from + 1,
      to: taskMarker.to - 1,
      insert: isTicked(view.state, taskMarker) ? ' ' : 'x',
    },
    annotations: isolateHistory.of('full'),
    userEvent: 'input.toggle',
  });
  view.focus();
  return true;
}

/** The checkbox of the note an event happened on, if any. */
function checkboxAt(event: Event, view: EditorView): Element | null {
  const box = event.target instanceof Element ? event.target.closest(`.${checkboxClass}`) : null;
  return box !== null && view.contentDOM.contains(box) ? box : null;
}

/** The task marker of the list item whose marker starts at a position of the text. */
function taskMarkerAt(state: EditorState, position: number): SyntaxNode | undefined {
  const mark = syntaxTree(state).resolveInner(position, 1);
  if (mark.name !== 'ListMark') return undefined;
  return mark.parent?.getChild('Task')?.getChild('TaskMarker') ?? undefined;
}
