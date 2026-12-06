---
status: superseded by ADR-0009
---

# Alexandria startet als lokale Web-App, nicht als Desktop-App

Der MVP besteht aus einem Node.js-Server (TypeScript), der in WSL läuft, und einer Oberfläche im Browser unter `localhost`, die sich als App-Fenster installieren lässt. Claude Code und Node.js sind nur in WSL installiert. Ein Server dort kommt also ohne Brücke an `claude` und an die Bibliothek, und es muss nichts für Windows gepackt werden. Die Oberfläche ist in jedem Fall Web-Technik, weil die brauchbaren EPUB-Renderer JavaScript-Bibliotheken sind.

## Considered Options

- **Native Desktop-App sofort (Electron oder Tauri):** Verschoben, weil dafür Claude Code zusätzlich unter Windows nötig wäre und das Bauen und Packen aus WSL umständlicher ist.

## Konsequenzen

- Wird eine echte Desktop-App nötig, ist Electron die vorgesehene Hülle, weil es den Node-Server unverändert übernimmt. Tauri würde einen Rust-Teil verlangen.
