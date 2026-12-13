import { Table, type BlockParser, type MarkdownConfig } from '@lezer/markdown';

/**
 * Tables as GitHub reads them, whether or not their lines end in spaces or in the `\r` of a file
 * from Windows. The table parser of `@lezer/markdown` (1.8.3) takes no table whose delimiter row
 * has anything after its last `|`, and reads a `\r` after the last `|` as one more cell. So this is
 * that parser, shown every line without the space at its end. It can go once the library reads such
 * tables itself.
 */
export const tablesWithSpaceAtLineEnds: MarkdownConfig = {
  parseBlock: (Table.parseBlock ?? []).map(ignoringSpaceAtLineEnds),
};

function ignoringSpaceAtLineEnds(parser: BlockParser): BlockParser {
  return {
    ...parser,
    // Whether a table starts in the first line of a block; the parser then gets its further lines.
    leaf(context, firstLine) {
      const table = parser.leaf?.(context, firstLine) ?? null;
      if (table === null) return null;
      const nextLine = table.nextLine.bind(table);
      // Replaced in the parser itself: the library knows its own table parsers by their class.
      table.nextLine = (blockContext, line, leaf) =>
        nextLine(
          blockContext,
          like(line, { text: line.text.trimEnd() }),
          like(leaf, { content: leaf.content.trimEnd() }),
        );
      return table;
    },
    // Whether a table starts in a line right below a paragraph, as its next line tells.
    endLeaf: (context, line, leaf) =>
      parser.endLeaf?.(
        like(context, { peekLine: () => context.peekLine().trimEnd() }),
        like(line, { text: line.text.trimEnd() }),
        leaf,
      ) ?? false,
  };
}

/** The same object to read from, but for the changes; the object itself stays as it is. */
function like<T extends object>(original: T, changes: Partial<T>): T {
  return Object.assign(Object.create(original) as T, changes);
}
