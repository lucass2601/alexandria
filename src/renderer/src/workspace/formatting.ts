import { Facet, type EditorState, type Range } from '@codemirror/state';
import { Decoration, WidgetType, type EditorView } from '@codemirror/view';
import type { SyntaxNode, SyntaxNodeRef } from '@lezer/common';

/**
 * What the live preview can do to show one Markdown element (ADR 0014). It only changes how the
 * text looks: the text in the editor stays the Markdown, character for character.
 */
interface ElementPreview {
  /** Shows the text from `from` to `to` with a CSS class, and the attributes, if any. */
  style(from: number, to: number, className: string, attributes?: Attributes): void;
  /**
   * Gives every line from the one at `from` to the one at `to` a CSS class, and the attributes, if
   * any, e.g. a `style` with CSS variables.
   */
  styleLines(from: number, to: number, className: string, attributes?: Attributes): void;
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

/** Shows one kind of Markdown element, named as in the syntax tree of `@lezer/markdown`. */
type ShowElement = (element: SyntaxNode, preview: ElementPreview, state: EditorState) => void;

/**
 * The elements the live preview shows formatted. Tables are shown as a whole, as grids
 * (table-grids.ts). Everything else stays as it is in the file.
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

/** The class of a link's text, which tells where it leads ({@link linkDestinationOf}). */
const linkClass = 'cm-preview-link';
const destinationAttribute = 'data-destination';

/**
 * The destination of the link an element of the editor belongs to, as the Markdown writes it;
 * `undefined` if it is no link.
 */
export function linkDestinationOf(element: Element): string | undefined {
  const linkText = element.closest(`.${linkClass}`);
  return linkText?.getAttribute(destinationAttribute) ?? undefined;
}

/**
 * How one node of the syntax tree appears formatted, as decorations of its text: none if the live
 * preview does not show this kind of element. `isWritingIn` says whether the reader is writing in
 * the lines of an element, so that its Markdown characters show. The one set of rules for all text
 * of a note, whether in its lines or in the cells of a grid.
 */
export function formattingOf(
  node: SyntaxNodeRef,
  state: EditorState,
  isWritingIn: (from: number, to: number) => boolean,
): Range<Decoration>[] {
  const show = shownElements[node.name];
  if (show === undefined) return [];
  const decorations: Range<Decoration>[] = [];
  const concealed = !isWritingIn(node.from, node.to);
  show(
    node.node,
    {
      style(from, to, className, attributes) {
        if (from < to) {
          decorations.push(Decoration.mark(markup(className, attributes)).range(from, to));
        }
      },
      styleLines(from, to, className, attributes) {
        const line = Decoration.line(markup(className, attributes));
        const last = state.doc.lineAt(to).number;
        for (let number = state.doc.lineAt(from).number; number <= last; number++) {
          decorations.push(line.range(state.doc.line(number).from));
        }
      },
      conceal(from, to) {
        if (!withinLine(from, to)) return;
        const decoration = concealed ? Decoration.replace({}) : markdownCharacters;
        decorations.push(decoration.range(from, to));
      },
      concealWith(from, to, widget) {
        if (!withinLine(from, to)) return;
        const decoration = concealed ? Decoration.replace({ widget }) : markdownCharacters;
        decorations.push(decoration.range(from, to));
      },
    },
    state,
  );
  return decorations;

  /** Whether the text is not empty and on one line: a plugin may not replace line breaks. */
  function withinLine(from: number, to: number): boolean {
    return from < to && state.doc.lineAt(from).to >= to;
  }
}

/**
 * Markdown characters that show because the reader is writing there: an element of their own, so
 * that the text beside them stays the same text node on the page whether they show or not. The red
 * line under a misspelled word hangs on that node, and Chromium checks the text of a new one only
 * once the reader types there: without this, the word would no longer count as misspelled.
 */
const markdownCharacters = Decoration.mark({ class: 'cm-preview-characters' });

/** Attributes of the elements on the page that show a text, by name. */
type Attributes = Readonly<Record<string, string>>;

function markup(className: string, attributes: Attributes | undefined) {
  return {
    class: className,
    ...(attributes === undefined ? {} : { attributes: { ...attributes } }),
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
function link(element: SyntaxNode, preview: ElementPreview, state: EditorState): void {
  const url = element.getChild('URL');
  const [opening, closing] = element.getChildren('LinkMark');
  if (url === null || opening === undefined || closing === undefined) return;
  if (opening.to === closing.from) return;
  styleLink(opening.to, closing.from, url, preview, state);
  preview.conceal(opening.from, opening.to);
  preview.conceal(closing.from, element.to);
}

/** `<https://example.org>`: the URL shown as a link, without the angle brackets. */
function autolink(element: SyntaxNode, preview: ElementPreview, state: EditorState): void {
  const url = element.getChild('URL');
  if (url === null) return;
  styleLink(url.from, url.to, url, preview, state);
  for (const mark of element.getChildren('LinkMark')) preview.conceal(mark.from, mark.to);
}

/** Shows a text as a link leading to the destination. */
function styleLink(
  from: number,
  to: number,
  destination: SyntaxNode,
  preview: ElementPreview,
  state: EditorState,
): void {
  preview.style(from, to, linkClass, {
    [destinationAttribute]: state.sliceDoc(destination.from, destination.to),
  });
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
    // The editor measures its lines; an image changes their height once it is loaded. In a note
    // shorter than the editor it measures them anew only after a change on the page, so the image is
    // put in even if it is there already: else clicks below it would land in the wrong line.
    image.onload = () => {
      shown.replaceChildren(image);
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
export function isTicked(state: EditorState, taskMarker: SyntaxNode): boolean {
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
 * The checkbox of a task, `- [ ]` or `- [x]`. The live preview ticks or clears it in the
 * text when the reader clicks it.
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

  /** The editor gets the clicks on the box: they change the text. */
  override ignoreEvent(): boolean {
    return false;
  }
}

export const checkboxClass = 'cm-preview-checkbox';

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
