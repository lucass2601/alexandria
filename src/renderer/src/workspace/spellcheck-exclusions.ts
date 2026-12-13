import { syntaxTree } from '@codemirror/language';
import type { Extension, Range } from '@codemirror/state';
import {
  Decoration,
  ViewPlugin,
  type DecorationSet,
  type EditorView,
  type ViewUpdate,
} from '@codemirror/view';

/**
 * The elements the spellcheck leaves out, named as in the syntax tree of `@lezer/markdown`: code
 * blocks, inline code and the addresses of links and images, in lines and in the Markdown of
 * tables alike. The text of a link is checked.
 */
const uncheckedElements: ReadonlySet<string> = new Set([
  'FencedCode',
  'CodeBlock',
  'InlineCode',
  'URL',
]);

const notChecked = Decoration.mark({ attributes: { spellcheck: 'false' } });

/**
 * Keeps the spellcheck of the system out of code and link addresses, which would otherwise be
 * full of red lines. Only marks how the text is shown, never changes it (ADR 0014). Whether the
 * spelling is checked at all is up to the editor (`spellcheck`) and the app's session.
 */
export function spellcheckExclusions(): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = exclusionsOf(view);
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.viewportChanged ||
          syntaxTree(update.startState) !== syntaxTree(update.state)
        ) {
          this.decorations = exclusionsOf(update.view);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}

function exclusionsOf(view: EditorView): DecorationSet {
  const exclusions: Range<Decoration>[] = [];
  syntaxTree(view.state).iterate({
    from: view.viewport.from,
    to: view.viewport.to,
    enter(node) {
      if (!uncheckedElements.has(node.name)) return true;
      if (node.from < node.to) exclusions.push(notChecked.range(node.from, node.to));
      return false;
    },
  });
  return Decoration.set(exclusions, true);
}
