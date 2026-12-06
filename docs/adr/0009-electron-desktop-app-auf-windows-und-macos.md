# Alexandria ist eine Electron-Desktop-App, die direkt auf Windows und macOS läuft

Alexandria läuft als Desktop-App mit Electron direkt unter Windows und macOS, nicht in WSL und nicht als Web-App im Browser. Der Grund für WSL aus ADR 0006 war das dort installierte Claude Code, und die KI ist nicht Teil des MVP. Zugleich liegt die Bibliothek in einem synchronisierten Ordner wie OneDrive oder iCloud (ADR 0008). Unter Windows ist das ein Windows-Ordner, auf den eine App in WSL nur langsam und mit unzuverlässiger Erkennung von Dateiänderungen zugreift. Electron bringt außerdem genau das mit, was die Abläufe in der Bibliothek brauchen: den Ordner-Dialog des Systems für die Wahl der Bibliothek und den Papierkorb des Systems für gelöschte Notizen. Diese Entscheidung löst ADR 0006 ab.

## Considered Options

- **Lokale Web-App mit Server und Browser** (ADR 0006), nativ statt in WSL: Verworfen, weil ein Browser dem Server keinen Ordnerpfad verrät (die Bibliothek müsste als Pfad eingetippt werden) und der Papierkorb nur über Umwege erreichbar wäre.
- **Tauri:** Verworfen wie schon in ADR 0006, weil es einen Rust-Teil verlangt.

## Konsequenzen

- Linux wird im MVP nicht berücksichtigt.
- Die Oberfläche bleibt Web-Technik, weil die brauchbaren EPUB-Renderer JavaScript-Bibliotheken sind. Die Logik bleibt TypeScript auf Node.js, jetzt im Hauptprozess von Electron statt in einem eigenen Server.
- Daten, die nur einen Rechner betreffen (welche Bibliothek geöffnet ist, die lokalen Buchkopien), liegen im üblichen App-Datenordner des Systems.
- Kommt die KI zurück (ADR 0005), muss Claude Code direkt unter Windows bzw. macOS installiert sein, nicht in WSL.
