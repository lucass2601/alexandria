import type { EPUB, TocItem } from 'foliate-js/epub.js';
import * as CFI from 'foliate-js/epubcfi.js';
import { SectionProgress, TOCProgress } from 'foliate-js/progress.js';
import { openEpub } from './open-epub';

/** An entry of the book's table of contents. */
export interface TocEntry {
  /** Unique within the table of contents. */
  id: number;
  label: string;
  /** Where the entry leads, for {@link ScrollingBookView.goTo}; `undefined` for a mere heading. */
  href: string | undefined;
  subentries: TocEntry[];
}

/** Where the reader is in the book: the text at the top of the reading area. */
export interface ReadingLocation {
  /** The table of contents entry of that text; `undefined` before the first entry. */
  tocEntryId: number | undefined;
  /** How far the reader is through the book, from 0 to 1. */
  fraction: number;
  /** The text at the reading line, as an EPUB CFI. */
  cfi: string;
}

/** What the view needs from the reading view around it. */
export interface BookViewOptions {
  /** A style sheet for every section's document, such as Alexandria's own design of the text. */
  styleSheet: string;
  /** Called whenever the location of the reader changes. */
  onRelocate(location: ReadingLocation): void;
  /**
   * Called when the reader follows a link that leads out of the book, with the link's `href` as
   * the book gives it, whatever its scheme. Links within the book the view follows itself.
   */
  onExternalLink(href: string): void;
}

/** A section of the book's reading order, shown in its own frame. */
interface SectionFrame {
  /** Index of the section in `book.sections`. */
  index: number;
  iframe: HTMLIFrameElement;
}

/**
 * The reading line: the text this far below the top of the reading area is where the reader is.
 * Text that the reader jumped to sits exactly at the top of the reading area, so the reading
 * line lies a little below, and rounding never attributes that text to the section before.
 */
const readingLineOffset = 32;

/**
 * `SectionProgress` also counts locations and reading time, by bytes per unit. The view only
 * uses the fraction, which does not depend on these.
 */
const unusedSizePerUnit = 1500;

/**
 * Styles added to every section's document. The frame grows with its document, so the document
 * must neither scroll itself nor take its height from the frame. In a cascade layer, so that not
 * even the book's own `!important` rules override them.
 */
const frameFittingStyles = `
@layer frame-fitting {
  html, body {
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    overflow: hidden !important;
  }
}
`;

/**
 * Shows an EPUB book as one continuous text that scrolls seamlessly across chapter ends.
 *
 * Every section of the reading order gets its own frame, one below the other, inside the given
 * scroll container. A frame is exactly as high as its document, so only the container scrolls.
 * The frames are sandboxed without `allow-scripts`: scripts in the book never run.
 */
export class ScrollingBookView {
  readonly #scroller: HTMLElement;
  readonly #options: BookViewOptions;
  readonly #column = document.createElement('div');
  readonly #frames: SectionFrame[] = [];
  readonly #tocProgress = new TOCProgress();
  readonly #resizeObserver = new ResizeObserver(() => {
    this.#fitAllFrames();
  });
  #book: EPUB | undefined;
  #sectionProgress: SectionProgress | undefined;
  #pendingReport: number | undefined;
  #destroyed = false;

  /**
   * @param scroller The scroll container the book text is placed in. It must have no other content.
   */
  constructor(scroller: HTMLElement, options: BookViewOptions) {
    this.#scroller = scroller;
    this.#options = options;
    this.#column.className = 'book-column';
  }

  /**
   * Opens the book and shows its text at the given place, or from the start. Resolves with its
   * table of contents.
   *
   * @param startAt An EPUB CFI as reported in a {@link ReadingLocation}. A place that is not in
   *   the book (e.g. from another version of it) is ignored.
   */
  async open(content: Uint8Array, startAt?: string): Promise<TocEntry[]> {
    const book = await openEpub(content);
    if (this.#wasDestroyed()) {
      book.destroy();
      return [];
    }
    this.#book = book;
    const toc = book.toc ?? [];
    await this.#tocProgress.init({
      toc,
      ids: book.sections.map((section) => section.id),
      splitHref: (href) => book.splitTOCHref(href),
      getFragment: (doc, id) => book.getTOCFragment(doc, id),
    });
    this.#sectionProgress = new SectionProgress(
      book.sections,
      unusedSizePerUnit,
      unusedSizePerUnit,
    );

    for (const [index, section] of book.sections.entries()) {
      if (section.linear === 'no') continue;
      const url = await section.load();
      if (this.#wasDestroyed()) return [];
      if (url === null) continue;
      this.#frames.push({ index, iframe: sectionFrame(url) });
    }
    this.#column.append(...this.#frames.map((frame) => frame.iframe));
    this.#scroller.append(this.#column);
    await Promise.all(this.#frames.map((frame) => this.#prepare(frame)));
    if (this.#wasDestroyed()) return [];

    this.#scroller.scrollTop = 0;
    if (startAt !== undefined) this.#goToCfi(startAt);
    this.#scroller.addEventListener('scroll', this.#scheduleReport, { passive: true });
    this.#resizeObserver.observe(this.#scroller);
    this.#report();
    return toc.map(tocEntry);
  }

  /**
   * Scrolls so that the target of a table of contents entry is at the top of the reading area.
   *
   * @param href A path in the book with an optional fragment, as table of contents entries give it.
   */
  goTo(href: string): void {
    const destination = this.#book?.resolveHref(href);
    if (!destination) return;
    const frame = this.#frames.find((candidate) => candidate.index === destination.index);
    const doc = frame?.iframe.contentDocument;
    if (!frame || !doc) return;
    const anchor = destination.anchor(doc);
    // The frame's document never scrolls, so positions in it are relative to the frame's top.
    const offsetInFrame = anchor ? anchor.getBoundingClientRect().top : 0;
    this.#scroller.scrollTop = this.#topOf(frame) + offsetInFrame;
    this.#report();
  }

  /** Scrolls so that the text an EPUB CFI marks sits at the reading line, if it is in the book. */
  #goToCfi(cfi: string): void {
    let target: { frame: SectionFrame; range: Range } | undefined;
    try {
      const destination = this.#book?.resolveCFI(cfi);
      const frame = this.#frames.find((candidate) => candidate.index === destination?.index);
      const doc = frame?.iframe.contentDocument;
      if (destination && frame && doc) target = { frame, range: destination.anchor(doc) };
    } catch {
      // Not a place in this book.
    }
    if (!target) return;
    // The reading line falls just inside the text's line, so that it is found there again.
    this.#scroller.scrollTop =
      this.#topOf(target.frame) + topOfRange(target.range) - readingLineOffset + 1;
  }

  /** Removes the book text and frees everything the view holds. Safe to call at any time. */
  destroy(): void {
    this.#destroyed = true;
    this.#scroller.removeEventListener('scroll', this.#scheduleReport);
    this.#resizeObserver.disconnect();
    if (this.#pendingReport !== undefined) cancelAnimationFrame(this.#pendingReport);
    this.#column.remove();
    this.#book?.destroy();
  }

  /**
   * Whether {@link destroy} was called. A method, not a field read, so that type narrowing does
   * not carry an earlier answer across `await`.
   */
  #wasDestroyed(): boolean {
    return this.#destroyed;
  }

  /**
   * Waits for a frame's document, then styles it and fits the frame to it, once the fonts it
   * uses are loaded.
   */
  async #prepare(frame: SectionFrame): Promise<void> {
    await new Promise((resolve) => {
      frame.iframe.addEventListener('load', resolve, { once: true });
    });
    const doc = frame.iframe.contentDocument;
    if (!doc || this.#wasDestroyed()) return;
    appendStyleSheet(doc, frameFittingStyles);
    appendStyleSheet(doc, this.#options.styleSheet);
    doc.addEventListener('click', (event) => {
      const href = linkTarget(event.target);
      if (href === undefined) return;
      // The section never leaves its frame: the view follows the link itself.
      event.preventDefault();
      this.#followLink(frame, href);
    });
    // Images that load later change the height of the document.
    doc.addEventListener(
      'load',
      () => {
        this.#fit(frame);
      },
      true,
    );
    // Laying out the document starts loading the fonts it uses; they change its height.
    this.#fit(frame);
    await doc.fonts.ready;
    this.#fit(frame);
  }

  /** Follows a link in a section's document: within the book, or out of it. */
  #followLink(frame: SectionFrame, href: string): void {
    const book = this.#book;
    if (!book) return;
    if (book.isExternal(href)) {
      this.#options.onExternalLink(href);
      return;
    }
    const section = book.sections[frame.index];
    if (section) this.goTo(section.resolveHref(href));
  }

  #fit(frame: SectionFrame): void {
    const doc = frame.iframe.contentDocument;
    if (!doc || this.#destroyed) return;
    const height = Math.ceil(doc.documentElement.getBoundingClientRect().height);
    frame.iframe.style.height = `${String(height)}px`;
  }

  #fitAllFrames(): void {
    for (const frame of this.#frames) this.#fit(frame);
    this.#scheduleReport();
  }

  /** Top of a frame in the scroll container's content. */
  #topOf(frame: SectionFrame): number {
    return (
      frame.iframe.getBoundingClientRect().top -
      this.#scroller.getBoundingClientRect().top +
      this.#scroller.scrollTop
    );
  }

  readonly #scheduleReport = (): void => {
    this.#pendingReport ??= requestAnimationFrame(() => {
      this.#pendingReport = undefined;
      this.#report();
    });
  };

  #report(): void {
    const location = this.#currentLocation();
    if (location) this.#options.onRelocate(location);
  }

  #currentLocation(): ReadingLocation | undefined {
    const scroller = this.#scroller;
    const readingLine = scroller.scrollTop + readingLineOffset;
    const frame = this.#frames.findLast((candidate) => this.#topOf(candidate) <= readingLine);
    const first = this.#frames[0];
    if (!this.#sectionProgress || !first) return undefined;
    const current = frame ?? first;

    const top = this.#topOf(current);
    const height = current.iframe.offsetHeight;
    const offsetInFrame = Math.max(0, readingLine - top);
    const fractionInSection = height > 0 ? Math.min(1, offsetInFrame / height) : 0;
    const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
    const fraction = atEnd
      ? 1
      : this.#sectionProgress.getProgress(current.index, fractionInSection).fraction;

    const range = rangeAt(current.iframe, offsetInFrame);
    const tocItem = this.#tocProgress.getProgress(current.index, range);
    const sectionCfi =
      this.#book?.sections[current.index]?.cfi ?? CFI.fake.fromIndex(current.index);
    const cfi = range ? CFI.joinIndir(sectionCfi, CFI.fromRange(range)) : sectionCfi;
    return { tocEntryId: tocItem?.id, fraction, cfi };
  }
}

/** A frame for a section's document that can never run scripts. */
function sectionFrame(url: string): HTMLIFrameElement {
  const iframe = document.createElement('iframe');
  // Without `allow-scripts`; `allow-same-origin` lets the view style and measure the document.
  iframe.sandbox.value = 'allow-same-origin';
  iframe.title = 'Buchtext';
  iframe.src = url;
  return iframe;
}

/** A collapsed range at the text a given distance below the top of the frame's document. */
function rangeAt(iframe: HTMLIFrameElement, offsetInFrame: number): Range | undefined {
  const doc = iframe.contentDocument;
  if (!doc) return undefined;
  const range = doc.createRange();
  const caret = doc.caretPositionFromPoint(doc.documentElement.clientWidth / 2, offsetInFrame);
  if (caret) {
    range.setStart(caret.offsetNode, caret.offset);
  } else {
    range.selectNodeContents(doc.body);
  }
  range.collapse(true);
  return range;
}

/** Top of a range, relative to its document. A collapsed range between elements has no box. */
function topOfRange(range: Range): number {
  const box = range.getClientRects()[0];
  if (box) return box.top;
  const node = range.startContainer;
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  return element?.getBoundingClientRect().top ?? 0;
}

function appendStyleSheet(doc: Document, css: string): void {
  const style = doc.createElement('style');
  style.textContent = css;
  (doc.querySelector('head') ?? doc.documentElement).append(style);
}

const xlinkNamespace = 'http://www.w3.org/1999/xlink';

/**
 * The `href` of the link an event target is or lies in, as the book gives it; `undefined` if it is
 * in no link. Works across frames, unlike `instanceof`, and for SVG links with `xlink:href`.
 */
function linkTarget(target: EventTarget | null): string | undefined {
  const node = target as Node | null;
  const element = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement;
  const link = element?.closest('a');
  if (!link) return undefined;
  return link.getAttribute('href') ?? link.getAttributeNS(xlinkNamespace, 'href') ?? undefined;
}

function tocEntry(item: TocItem): TocEntry {
  return {
    id: item.id ?? -1,
    label: item.label ?? '',
    href: item.href ?? undefined,
    subentries: (item.subitems ?? []).map(tocEntry),
  };
}
