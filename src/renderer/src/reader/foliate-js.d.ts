// Types for the vendored foliate-js modules (vendor/foliate-js), as far as the app uses them.
// foliate-js is plain JavaScript; these declarations follow its README and source.

declare module 'foliate-js/epub.js' {
  /** Gives the EPUB reader access to the files inside the EPUB container, by path. */
  export interface EpubFiles {
    /** The text of a file; `null` if there is no such file. */
    loadText(path: string): string | null;
    /** The content of a file; `null` if there is no such file. */
    loadBlob(path: string): Blob | null;
    /** The size of a file in bytes; 0 if there is no such file. */
    getSize(path: string): number;
  }

  /** One file of the book's reading order (an item of the spine). */
  export interface Section {
    /** Identifies the section; the path of its file. */
    id: string;
    /** Loads the section with its resources and gives a `blob:` URL of its document. */
    load(): Promise<string | null>;
    /** `"no"` if the section is not part of the linear reading order. */
    linear?: string;
    /** Size of the section's file in bytes. */
    size: number;
    /** EPUB CFI of the section's item in the spine; places in the section build on it. */
    cfi?: string;
    /**
     * The path in the book a link in the section's document leads to, with its fragment, e.g.
     * `OEBPS/notes.xhtml#note-1` for `notes.xhtml#note-1`. Give it the link's `href` attribute.
     */
    resolveHref(href: string): string;
  }

  export interface TocItem {
    label?: string | null;
    /** Path of the target file, possibly with a fragment; `null` for a heading without target. */
    href: string | null;
    subitems?: TocItem[] | null;
    /** Set by `TOCProgress.init`: unique within the table of contents. */
    id?: number;
  }

  /** Where a link or table of contents entry leads. */
  export interface Destination {
    /** Index of the target section in `sections`. */
    index: number;
    /** The target inside the section's document; 0 for its start. */
    anchor(doc: Document): Element | Range | 0 | null;
  }

  /** Details of the `load` event of `transformTarget`, sent before a resource is loaded. */
  export interface ResourceLoad {
    type: string;
    isScript: boolean;
    /** Set to `false` to keep the resource from being loaded. */
    allow: boolean | Promise<boolean>;
  }

  export class EPUB {
    constructor(files: EpubFiles);
    /** Reads container, package and navigation. Throws if the book cannot be read. */
    init(): Promise<this>;
    sections: Section[];
    toc?: TocItem[];
    /** Sends a `load` event with {@link ResourceLoad} details before loading a resource. */
    transformTarget: EventTarget;
    /** Where a path in the book leads, as given by {@link Section.resolveHref}. */
    resolveHref(href: string): Destination | null;
    /** Whether a link's `href` leads out of the book: it names a scheme (other than `blob:`). */
    isExternal(href: string): boolean;
    /** Where an EPUB CFI leads. `index` is -1 if the book has no such section. */
    resolveCFI(cfi: string): { index: number; anchor(doc: Document): Range };
    splitTOCHref(href: string | null): string[];
    getTOCFragment(doc: Document, id: string): Element | null;
    /** Frees the `blob:` URLs of the loaded sections and resources. */
    destroy(): void;
  }
}

declare module 'foliate-js/progress.js' {
  import type { Section, TocItem } from 'foliate-js/epub.js';

  /** Finds the table of contents entry a place in the book belongs to. */
  export class TOCProgress {
    /** Prepares the lookup and sets a unique `id` on every entry of `toc`. */
    init(options: {
      toc: TocItem[];
      /** The `id` of every section, in order. */
      ids: string[];
      splitHref(href: string | null): string[];
      getFragment(doc: Document, id: string): Element | null;
    }): Promise<void>;
    /** The entry for a place in a section; `range` marks the place within its document. */
    getProgress(index: number, range?: Range): TocItem | null | undefined;
  }

  /** Reading progress through the whole book, weighted by the size of the sections. */
  export class SectionProgress {
    constructor(sections: Section[], sizePerLocation: number, sizePerTimeUnit: number);
    getProgress(index: number, fractionInSection: number): { fraction: number };
  }
}

declare module 'foliate-js/epubcfi.js' {
  /** The EPUB CFI of a range in a section's document, relative to that document. */
  export function fromRange(range: Range): string;
  /** Joins EPUB CFIs across documents, e.g. a section's CFI with a CFI inside its document. */
  export function joinIndir(...cfis: string[]): string;
  /** CFIs for books without a package document, from the index of the section. */
  export const fake: { fromIndex(index: number): string };
}
