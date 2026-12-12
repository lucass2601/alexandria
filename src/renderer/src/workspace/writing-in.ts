import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

const focusChanged = StateEffect.define<boolean>();

const focusField = StateField.define<boolean>({
  create: () => false,
  update: (focused, transaction) =>
    transaction.effects.reduce(
      (latest, effect) => (effect.is(focusChanged) ? effect.value : latest),
      focused,
    ),
});

/**
 * Keeps in the state of the editor whether it has the focus, so that what depends only on the
 * state can tell where the reader is writing, too ({@link writingIn}).
 */
export function editorFocus(): Extension {
  return [
    focusField,
    EditorView.focusChangeEffect.of((_state, focused) => focusChanged.of(focused)),
  ];
}

/** Whether the editor has the focus. Needs {@link editorFocus}. */
export function hasEditorFocus(state: EditorState): boolean {
  return state.field(focusField);
}

/**
 * Whether the reader is writing in the lines from the one at `from` to the one at `to`: the
 * editor has the focus, and the cursor or the selection touches one of them. The one rule for
 * where the live preview shows the Markdown. Needs {@link editorFocus}.
 */
export function writingIn(state: EditorState): (from: number, to: number) => boolean {
  if (!hasEditorFocus(state)) return () => false;
  const { doc, selection } = state;
  return (from, to) => {
    const start = doc.lineAt(from).from;
    const end = doc.lineAt(to).to;
    return selection.ranges.some((range) => range.from <= end && range.to >= start);
  };
}
