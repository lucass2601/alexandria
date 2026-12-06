# Die Bibliothek ist synchronisierbar, die Bücher liegen als lokale Kopie auf jedem Rechner

Die Bibliothek ist ein vom Nutzer gewählter Ordner, den er mit einem Dienst wie OneDrive oder iCloud zwischen seinen Rechnern synchronisieren darf, ähnlich einem Obsidian-Vault. Darin liegen die Notizordner, der Lesefortschritt, Titel, Autor und Buch-ID jedes Buchs sowie das Archiv. Die Buchdateien liegen nicht darin: Beim Hinzufügen kopiert Alexandria die EPUB-Datei in einen eigenen lokalen Ordner auf dem jeweiligen Rechner, der nie synchronisiert wird. Auf einem zweiten Rechner fügt der Nutzer das Buch dort erneut hinzu, und Alexandria erkennt es an der Buch-ID (ADR 0004). So wandern Notizen und Lesefortschritt zwischen den Rechnern mit, ohne dass ein Buch in die Cloud gelangt (ADR 0001). Diese Entscheidung löst ADR 0002 ab.

## Considered Options

- **Alles in einem Ordner** (ADR 0002): Backup und Umzug bestehen aus dem Kopieren eines Ordners. Verworfen, weil dann jeder, der seine Notizen zwischen Rechnern abgleichen will, die Bücher mit in die Cloud schiebt.
- **Bücher dort öffnen, wo sie liegen, statt sie zu kopieren:** Verworfen, weil eine Datei, die der Nutzer später verschiebt (etwa beim Aufräumen von „Downloads“), dann nicht mehr gefunden würde.
- **Eigener Sync in Alexandria:** Vorerst verworfen. Ein externer Dienst ist einfacher, und der Nutzer bleibt frei in der Wahl.

## Konsequenzen

- Jeder Rechner merkt sich lokal, welche Bibliothek geöffnet ist und wo seine Buchkopien liegen. Diese Angaben werden nicht synchronisiert, weil die Pfade sich je Rechner unterscheiden.
- Steht ein Buch in der Bibliothek, fehlt aber auf diesem Rechner, zeigt Alexandria es trotzdem an und lässt die Datei per Auswahl ergänzen.
- Die Zuordnung von Fingerabdruck zu Buch-ID für EPUB-Dateien ohne Kennung (ADR 0004) liegt in der Bibliothek, damit sie auf allen Rechnern gilt.
- Liest der Nutzer auf zwei Rechnern gleichzeitig, gewinnt der zuletzt gespeicherte Lesefortschritt.
- Ein Buch zu entfernen wirkt auf allen Rechnern. Der Nutzer wählt dabei ausdrücklich, ob Notizordner und Lesefortschritt ins Archiv wandern oder gelöscht werden. Ohne diese Wahl löscht Alexandria nie Notizen. Andere Rechner löschen ihre lokale Buchkopie beim nächsten Start.
- Die Warnung vor einer Bibliothek in einem synchronisierten Ordner (Konsequenz aus ADR 0001) entfällt: Die Bibliothek darf synchronisiert werden, und die Buchkopien legt Alexandria selbst lokal ab. Der Grundsatz aus ADR 0001 bleibt: Alexandria selbst lädt nie ein Buch hoch.
- Im MVP gibt es pro Rechner genau eine geöffnete Bibliothek.
