# foliate-js (vendored)

Unchanged copies of three modules of [foliate-js](https://github.com/johnfactotum/foliate-js) by John Factotum, MIT license (`LICENSE`).

- Source: commit `78914aef4466eb960965702401634c2cb348e9b1` (2026-05-01) on `main`
- Files: `epub.js` (reads an EPUB into sections, table of contents and metadata), `epubcfi.js` (EPUB CFI, imported by `epub.js`), `progress.js` (current table-of-contents entry, reading progress)

Why vendored and not from npm: foliate-js has no release. The npm package `foliate-js` is published by a third party, not by the author, and the author recommends including the repository as a copy. See ADR 0012.

The app imports these files as `foliate-js/<file>.js` (Vite alias in `electron.vite.config.ts`). Their types are declared in `src/renderer/src/reader/foliate-js.d.ts`, only as far as the app uses them.

To update: replace the files with the same files from a newer commit, update the commit above, and run `npm run check`. Do not edit the files here.
