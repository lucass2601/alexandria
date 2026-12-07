import { syntaxTree } from '@codemirror/language';
import { isolateHistory } from '@codemirror/commands';
import { Facet, type EditorState, type Extension, type Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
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
  /**
   * Gives every line from the one at `from` to the one at `to` a CSS class, and the attributes, if
   * any, e.g. a `style` with CSS variables.
   */
  styleLines(
    from: number,
    to: number,
    className: string,
    attributes?: Readonly<Record<string, string>>,
  ): void;
  /**
   * Hides Markdown characters, unless the reader is writing in the element: while the editor
   * has the focus and the cursor or the selection is on one of the element's lines. So the
   * characters of a block spanning several lines show as long as the reader writes in it. Only
   * within one line.
   */
  conceal(from: number, to: number): void;
  /**
   * Shows something else in place of the text, e.g. an image instead of its Markdown, unless the
   * reader is writing in the element (see {@link conceal}). Only within one line.
   */
  concealWith(from: number, to: number, widget: WidgetType): void;
}

/** How the live preview shows an image a note embeds, e.g. `![Karte](bilder/karte.png)`. */
export type ImageDisplay =
  /** Loaded from the URL; shown as not found if it does not load. */
  | { kind: 'load'; url: string }
  /** Never loaded, shown as not found: e.g. it lies outside the note folder. */
  | { kind: 'notFound' }
  /** Not shown: its Markdown stays as it is, e.g. for an image from the web. */
  | { kind: 'source' };

/**
 * How the live preview shows the image with a destination, as the Markdown writes it. Without one,
 * images stay Markdown.
 */
export const imageDisplay = Facet.define<
  (destination: string) => ImageDisplay,
  (destination: string) => ImageDisplay
>({
  combine: (displays) => displays[0] ?? (() => ({ kind: 'source' })),
});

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
  Link: link,
  Autolink: autolink,
  Image: image,
  ListItem: listItem,
  ListMark: listMark,
  Blockquote: blockquote,
  FencedCode: fencedCode,
  CodeBlock: codeBlock,
  HorizontalRule: horizontalRule,
};

/**
 * Elements that stay as they are in the file with everything they hold, e.g. a table with
 * formatting in its cells: the live preview does not show them yet (PRD #22).
 */
const elementsShownAsSource: ReadonlySet<string> = new Set(['Table']);

/** The class of a link's text; a click with Ctrl (Cmd on macOS) on it opens the link. */
const linkClass = 'cm-preview-link';

/**
 * The live preview: the note appears formatted while the reader writes it, the Markdown
 * characters only show where the reader writes (ADR 0014). A click with Ctrl (Cmd on macOS) on a
 * link opens it through {@link linkOpening}; a plain click only puts the cursor there. A click on a
 * checkbox ticks or clears it.
 */
export function livePreview(): Extension {
  return [
    formatting(),
    EditorView.domEventHandlers({
      mousedown: (event, view) =>
        openLinkClicked(event, view) || toggleCheckboxClicked(event, view),
      // The text alone says whether a checkbox is ticked: the box never ticks itself.
      click: (event, view) => {
        if (checkboxAt(event, view) === null) return false;
        event.preventDefault();
        return true;
      },
    }),
  ];
}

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
          update.focusChanged ||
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
  const isWritingIn = writingIn(view);

  syntaxTree(state).iterate({
    from: view.viewport.from,
    to: view.viewport.to,
    enter(node) {
      if (elementsShownAsSource.has(node.name)) return false;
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
          styleLines(from, to, className, attributes) {
            const line = Decoration.line({
              class: className,
              ...(attributes === undefined ? {} : { attributes: { ...attributes } }),
            });
            const last = state.doc.lineAt(to).number;
            for (let number = state.doc.lineAt(from).number; number <= last; number++) {
              decorations.push(line.range(state.doc.line(number).from));
            }
          },
          conceal(from, to) {
            if (concealed && withinLine(from, to)) {
              decorations.push(Decoration.replace({}).range(from, to));
            }
          },
          concealWith(from, to, widget) {
            if (concealed && withinLine(from, to)) {
              decorations.push(Decoration.replace({ widget }).range(from, to));
            }
          },
        },
        state,
      );
    },
  });
  return Decoration.set(decorations, true);

  /** Whether the text is not empty and on one line: a plugin may not replace line breaks. */
  function withinLine(from: number, to: number): boolean {
    return from < to && state.doc.lineAt(from).to >= to;
  }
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

/**
 * `[Kapitel 2](kapitel-2.md)`: only the link's text, shown as a link. Reference links
 * (`[Kapitel 2][k2]`) and links without text or destination stay Markdown.
 */
function link(element: SyntaxNode, preview: ElementPreview): void {
  const [opening, closing] = element.getChildren('LinkMark');
  if (element.getChild('URL') === null || opening === undefined || closing === undefined) return;
  if (opening.to === closing.from) return;
  preview.style(opening.to, closing.from, linkClass);
  preview.conceal(opening.from, opening.to);
  preview.conceal(closing.from, element.to);
}

/** `<https://example.org>`: the URL shown as a link, without the angle brackets. */
function autolink(element: SyntaxNode, preview: ElementPreview): void {
  const url = element.getChild('URL');
  if (url === null) return;
  preview.style(url.from, url.to, linkClass);
  for (const mark of element.getChildren('LinkMark')) preview.conceal(mark.from, mark.to);
}

/**
 * Opens the link the reader clicked with Ctrl (Cmd on macOS), instead of putting the cursor
 * there. Any other click is left to the editor.
 */
function openLinkClicked(event: MouseEvent, view: EditorView): boolean {
  if (event.button !== 0 || !(onMac ? event.metaKey : event.ctrlKey)) return false;
  const open = view.state.facet(linkOpening);
  const linkText = event.target instanceof Element ? event.target.closest(`.${linkClass}`) : null;
  if (open === undefined || linkText === null || !view.contentDOM.contains(linkText)) return false;
  const destination = linkDestinationAt(view.state, view.posAtDOM(linkText));
  if (destination === undefined) return false;
  event.preventDefault();
  open(destination);
  return true;
}

const onMac = navigator.userAgent.includes('Mac');

/** The destination of the link at a position of the text, as the Markdown writes it. */
function linkDestinationAt(state: EditorState, position: number): string | undefined {
  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(position, 1);
    node !== null;
    node = node.parent
  ) {
    if (node.name === 'Link' || node.name === 'Autolink') {
      const url = node.getChild('URL');
      return url === null ? undefined : state.sliceDoc(url.from, url.to);
    }
  }
  return undefined;
}

/**
 * `![Karte](bilder/karte.png)`: the image instead of its Markdown, as {@link imageDisplay} says.
 * Reference images (`![Karte][karte]`) stay Markdown.
 */
function image(element: SyntaxNode, preview: ElementPreview, state: EditorState): void {
  const url = element.getChild('URL');
  const [, closingBracket] = element.getChildren('LinkMark');
  if (url === null || closingBracket === undefined) return;
  const destination = state.sliceDoc(url.from, url.to);
  const display = state.facet(imageDisplay)(destination);
  if (display.kind === 'source') return;
  // The text between `![` and `]`.
  const description = state.sliceDoc(element.from + 2, closingBracket.from);
  preview.concealWith(element.from, element.to, new ImageWidget(display, description, destination));
}

/** An image of a note, or the notice that it is not found. */
class ImageWidget extends WidgetType {
  constructor(
    readonly display: Exclude<ImageDisplay, { kind: 'source' }>,
    readonly description: string,
    readonly destination: string,
  ) {
    super();
  }

  override eq(other: ImageWidget): boolean {
    return (
      other.description === this.description &&
      other.destination === this.destination &&
      (other.display.kind === 'load' ? other.display.url : undefined) ===
        (this.display.kind === 'load' ? this.display.url : undefined)
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const shown = document.createElement('span');
    shown.className = 'cm-preview-image';
    this.show(shown, view);
    return shown;
  }

  /** Shows a changed image in the same element: the old one stays until the new one is loaded. */
  override updateDOM(shown: HTMLElement, view: EditorView): boolean {
    this.show(shown, view);
    return true;
  }

  private show(shown: HTMLElement, view: EditorView): void {
    if (this.display.kind === 'notFound') {
      shown.replaceChildren(this.notFound());
      view.requestMeasure();
      return;
    }
    // A notice of an image not found stays until the image is there after all.
    const image = shown.querySelector('img') ?? document.createElement('img');
    if (!shown.hasChildNodes()) shown.append(image);
    image.alt = this.description;
    // The editor measures its lines; an image changes their height once it is loaded.
    image.onload = () => {
      if (image.parentNode !== shown) shown.replaceChildren(image);
      view.requestMeasure();
    };
    image.onerror = () => {
      shown.replaceChildren(this.notFound());
      view.requestMeasure();
    };
    image.src = this.display.url;
  }

  private notFound(): HTMLElement {
    const notice = document.createElement('span');
    notice.className = 'cm-preview-image-not-found';
    notice.textContent = `Bild nicht gefunden: ${this.destination}`;
    return notice;
  }

  /** A click on the image puts the cursor there, so that its Markdown shows. */
  override ignoreEvent(): boolean {
    return false;
  }
}

/**
 * A list item: its first line indented by how deeply the list is nested, with a hanging indent so
 * that wrapped lines start below the item's text, not below its marker; its further lines below
 * the text. The lines of lists nested in it are left to their own items. The spaces before a
 * marker stay as they are.
 */
function listItem(item: SyntaxNode, preview: ElementPreview, state: EditorState): void {
  const depth = { style: `--list-depth: ${String(listDepthOf(item))}` };
  const first = state.doc.lineAt(item.from);
  preview.styleLines(first.from, first.from, 'cm-preview-list-item', depth);
  const nestedLists = [...item.getChildren('BulletList'), ...item.getChildren('OrderedList')];
  const last = state.doc.lineAt(item.to).number;
  for (let number = first.number + 1; number <= last; number++) {
    const line = state.doc.line(number);
    if (nestedLists.some((list) => list.from <= line.to && list.to >= line.from)) continue;
    preview.styleLines(line.from, line.from, 'cm-preview-list-text', depth);
  }
}

/** How many lists hold the list item, the one it is in included. */
function listDepthOf(item: SyntaxNode): number {
  let depth = 0;
  for (let node = item.parent; node !== null; node = node.parent) {
    if (node.name === 'BulletList' || node.name === 'OrderedList') depth++;
  }
  return depth;
}

/**
 * The marker of a list item, shown on its own line: `-`, `*` or `+` as a bullet, `- [ ]` and
 * `- [x]` as a checkbox. Numbers of ordered lists stay as they are.
 */
function listMark(mark: SyntaxNode, preview: ElementPreview, state: EditorState): void {
  const item = mark.parent;
  const taskMarker = item?.getChild('Task')?.getChild('TaskMarker');
  if (taskMarker !== null && taskMarker !== undefined) {
    preview.concealWith(mark.from, taskMarker.to, new CheckboxWidget(isTicked(state, taskMarker)));
  } else if (item?.parent?.name === 'BulletList') {
    preview.concealWith(mark.from, mark.to, new BulletWidget());
  }
}

/** Whether a task marker, `[ ]` or `[x]`, is ticked. */
function isTicked(state: EditorState, taskMarker: SyntaxNode): boolean {
  return state.sliceDoc(taskMarker.from + 1, taskMarker.to - 1).toLowerCase() === 'x';
}

/** The bullet of an item of a list with `-`, `*` or `+`. */
class BulletWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }

  toDOM(): HTMLElement {
    const shown = document.createElement('span');
    shown.className = 'cm-preview-bullet';
    shown.textContent = '•';
    return shown;
  }

  /** A click on the bullet puts the cursor there, so that its Markdown shows. */
  override ignoreEvent(): boolean {
    return false;
  }
}

/**
 * The checkbox of a task, `- [ ]` or `- [x]`. A click on it ticks or clears it in the text
 * ({@link toggleCheckboxClicked}).
 */
class CheckboxWidget extends WidgetType {
  constructor(readonly ticked: boolean) {
    super();
  }

  override eq(other: CheckboxWidget): boolean {
    return other.ticked === this.ticked;
  }

  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.className = checkboxClass;
    box.checked = this.ticked;
    box.disabled = view.state.readOnly;
    // The reader writes in the editor: the box is clicked, never focused.
    box.tabIndex = -1;
    return box;
  }

  /** The editor gets the clicks on the box, see {@link toggleCheckboxClicked}. */
  override ignoreEvent(): boolean {
    return false;
  }
}

const checkboxClass = 'cm-preview-checkbox';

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

/**
 * `> Zitat`: every line of the quote indented, with a line at its edge; the `>` and a space after
 * it hidden. Quotes nested in it show their own.
 */
function blockquote(quote: SyntaxNode, preview: ElementPreview, state: EditorState): void {
  preview.styleLines(quote.from, quote.to, 'cm-preview-quote');
  for (const mark of ownDescendants(quote, 'QuoteMark', 'Blockquote')) {
    preview.conceal(
      mark.from,
      state.sliceDoc(mark.to, mark.to + 1) === ' ' ? mark.to + 1 : mark.to,
    );
  }
}

/** The nodes with a name below `node`, except those in nodes named `nested` below it. */
function ownDescendants(node: SyntaxNode, name: string, nested: string): SyntaxNode[] {
  const found: SyntaxNode[] = [];
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    if (child.name === name) found.push(child);
    else if (child.name !== nested) found.push(...ownDescendants(child, name, nested));
  }
  return found;
}

/**
 * A code block between fences, ```` ``` ````: in a monospaced font on a background of its own; the
 * fences, with the language after the opening one, hidden.
 */
function fencedCode(code: SyntaxNode, preview: ElementPreview, state: EditorState): void {
  codeBlock(code, preview);
  const [opening, closing] = code.getChildren('CodeMark');
  for (const fence of [opening, closing]) {
    if (fence === undefined) continue;
    // The fence to the end of its line; spaces before it are left, they may hold other marks.
    preview.conceal(fence.from, state.doc.lineAt(fence.from).to);
  }
}

/**
 * A code block, e.g. indented by four spaces: in a monospaced font on a background of its own,
 * with round corners at its first and last line.
 */
function codeBlock(code: SyntaxNode, preview: ElementPreview): void {
  preview.styleLines(code.from, code.to, 'cm-preview-code-block');
  preview.styleLines(code.from, code.from, 'cm-preview-code-block-first');
  preview.styleLines(code.to, code.to, 'cm-preview-code-block-last');
}

/** `---`, `***` or `___`: a line across the editor. */
function horizontalRule(rule: SyntaxNode, preview: ElementPreview): void {
  preview.concealWith(rule.from, rule.to, new RuleWidget());
}

class RuleWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }

  toDOM(): HTMLElement {
    const shown = document.createElement('span');
    shown.className = 'cm-preview-rule';
    return shown;
  }

  /** A click on the rule puts the cursor there, so that its Markdown shows. */
  override ignoreEvent(): boolean {
    return false;
  }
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
