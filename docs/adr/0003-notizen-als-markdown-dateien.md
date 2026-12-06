# Notizen sind einfache Markdown-Dateien, nicht Datenbankeinträge

Notizen liegen als normale Markdown-Dateien im Notizordner eines Buchs, in einer Struktur, die der Nutzer frei wählt. Sie liegen nicht in der internen Datenbank. So gehören die Notizen dem Nutzer, sind ohne Alexandria lesbar und mit jedem Editor bearbeitbar. Dafür muss die App damit leben, dass Dateien sich auch außerhalb von ihr ändern. Kompatibilität mit Obsidian (Wikilinks, Frontmatter-Konventionen, Plugins) ist ausdrücklich kein Ziel.

## Konsequenzen

- Alexandria schützt Notizen nur vor dem, was Alexandria selbst tut: Es löscht nie ohne ausdrückliche Wahl und überschreibt nie still eine Änderung von außen. Was der Nutzer außerhalb von Alexandria mit seinen Notizen macht, liegt in seiner Verantwortung. Löscht er eine Notiz oder einen Notizordner im Datei-Explorer, sind sie weg. Alexandria warnt nicht und versucht nicht, sie wiederherzustellen.
