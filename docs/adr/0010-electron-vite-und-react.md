# Die App wird mit electron-vite gebaut, die Oberfläche mit React

Alexandria baut Hauptprozess, Preload-Skript und Oberfläche mit electron-vite (auf Vite) aus einer einzigen Konfiguration. Die Oberfläche ist mit React geschrieben. `npm start` baut die App und startet sie (`electron-vite preview`), `npm run dev` startet sie mit automatischem Neuladen bei Änderungen. Nach `npm install` läuft alles ohne Internet: Schriften und alle Abhängigkeiten liegen lokal, das Electron-Programm selbst wird beim Installieren geladen.

## Considered Options

- **Bundler: Electron Forge mit webpack:** Verworfen. Mehr Konfiguration, langsamer, und die Stärken von Forge (Installer, Signatur) braucht der MVP nicht.
- **Bundler: eigene Skripte mit `tsc` oder esbuild:** Verworfen. Hauptprozess, Preload und Oberfläche brauchen je eigene Ausgabeformate und ein Neuladen in der Entwicklung; das selbst zu pflegen ist genau die Art Abkürzung, die später zur Last wird.
- **UI: Svelte oder Solid:** Kleiner und schneller, aber weniger verbreitet. Für eine App, die über Jahre gepflegt und zu großen Teilen von Agenten geschrieben wird, zählt, dass das Werkzeug gut bekannt ist und die Fehlerprüfung (ESLint-Regeln für Hooks) ausgereift ist.
- **UI: ohne Framework:** Verworfen. Leseansicht, Notizbaum, Editor mit Konfliktzuständen und Dialoge brauchen Zustandsverwaltung; ohne Framework entstünde ein eigenes.

## Konsequenzen

- Die Oberfläche ist eine React-App unter `src/renderer/`, Hauptprozess und Preload liegen unter `src/main/` und `src/preload/`, gemeinsame Typen der Schnittstelle unter `src/shared/`.
- Die Oberflächen-Tests (Playwright) laufen gegen die gebaute App in `out/`, deshalb baut `npm run test:e2e` vorher.
- Electron lädt sein Programm seit Version 45 erst beim ersten Start. Damit `npm start` offline funktioniert, lädt ein `postinstall`-Skript es schon bei `npm install`.
- Die EPUB-Darstellung ist davon unabhängig: Der EPUB-Renderer wird als JavaScript-Bibliothek eingebunden, nicht als React-Komponente gewählt.
