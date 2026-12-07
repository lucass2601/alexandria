// Alexandria's own design for the book text. Every section's document gets this style sheet: it
// overrides the book's fonts, colors, font sizes and line spacing for the running text, and keeps
// its structure (emphasis, headings, indentation, images).

/** The font family of the book text, declared by the app's style sheet with `@font-face`. */
const bookFontFamily = 'Literata Variable';

/**
 * The style sheet for a section's document. Reads the design tokens and the book font's
 * `@font-face` rules from the app's own document, so that the app's style sheet stays their only
 * source.
 */
export function bookStyleSheet(): string {
  const app = getComputedStyle(document.documentElement);
  const token = (name: string) => app.getPropertyValue(name).trim();
  const ink = token('--ink');
  const accent = token('--acc');
  const selection = token('--sel');
  const font = token('--book');
  const fontSize = token('--book-size');
  const lineHeight = token('--book-leading');

  // Important declarations in a cascade layer beat every important declaration outside of
  // layers, whatever its specificity: the book's own `!important` rules cannot override these.
  return `
${bookFontFaces()}

@layer alexandria {

:root {
  color-scheme: light;
}

html, body {
  width: auto !important;
  max-width: none !important;
  margin: 0 !important;
  padding: 0 !important;
  background: transparent !important;
  color: ${ink} !important;
  font-family: ${font} !important;
  font-size: ${fontSize} !important;
  line-height: ${lineHeight} !important;
}

body {
  hyphens: auto;
  overflow-wrap: break-word;
}

/* Running text: one font, color and line spacing, whatever the book sets. */
body * {
  font-family: inherit !important;
  line-height: inherit !important;
  color: inherit !important;
  background-color: transparent !important;
}

body *:not(h1, h2, h3, h4, h5, h6, sub, sup, small, code, kbd, samp, pre, tt) {
  font-size: inherit !important;
}

/* Headings stay headings, in sizes of Alexandria's own. */
body :is(h1, h2, h3, h4, h5, h6) {
  font-weight: 600 !important;
  line-height: 1.3 !important;
}
body h1 { font-size: 1.5em !important; }
body h2 { font-size: 1.3em !important; }
body h3 { font-size: 1.15em !important; }
body :is(h4, h5, h6) { font-size: 1em !important; }

body :is(code, kbd, samp, pre, tt) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important;
  font-size: 0.85em !important;
}

body a[href] {
  color: ${accent} !important;
  text-decoration: none !important;
}

body :is(img, svg, video) {
  max-width: 100% !important;
}

body img {
  height: auto !important;
  object-fit: contain;
}

::selection {
  background: ${selection};
}

}
`;
}

/**
 * The `@font-face` rules of the book font, as the app's style sheets declare them. A section's
 * document is a `blob:` document, so relative font URLs would not lead to the font files: every
 * URL is made absolute.
 */
function bookFontFaces(): string {
  const rules: string[] = [];
  for (const sheet of document.styleSheets) {
    const base = sheet.href ?? document.baseURI;
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      if (!rule.style.getPropertyValue('font-family').includes(bookFontFamily)) continue;
      rules.push(
        rule.cssText.replace(
          /url\(\s*(['"]?)(.*?)\1\s*\)/g,
          (_match, _quote, url: string) => `url("${new URL(url, base).href}")`,
        ),
      );
    }
  }
  return rules.join('\n');
}
