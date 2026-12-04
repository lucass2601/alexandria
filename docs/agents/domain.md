# Domain-Docs

Wie die Engineering-Skills die Domain-Dokumentation dieses Repos nutzen sollen, wenn sie die Codebasis erkunden.

## Vor dem Erkunden lesen

- **`GLOSSARY.md`** im Repo-Root.
- **`docs/adr/`**: Lies die ADRs, die den Bereich betreffen, in dem du gleich arbeitest.

Falls eine dieser Dateien nicht existiert, **mach einfach still weiter**. Weise nicht auf ihr Fehlen hin und schlage nicht vor, sie vorab anzulegen. Der Skill `/domain-modeling` (erreichbar über `/grill-with-docs` und `/improve-codebase-architecture`) legt sie bei Bedarf an, sobald Begriffe oder Entscheidungen tatsächlich geklärt werden.

## Dateistruktur

Dieses Repo ist **single-context**:

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-beispiel-entscheidung.md
│   └── 0002-weitere-entscheidung.md
└── src/
```

Sollte das Repo später in mehrere Kontexte zerfallen, kommt eine `GLOSSARY-MAP.md` in den Root, die auf je eine `GLOSSARY.md` pro Kontext verweist (z. B. `src/<kontext>/GLOSSARY.md` plus `src/<kontext>/docs/adr/` für kontextspezifische Entscheidungen). Existiert eine `GLOSSARY-MAP.md`, lies sie und jede für das Thema relevante `GLOSSARY.md`.

## Das Vokabular des Glossars verwenden

Wenn deine Ausgabe ein Domain-Konzept benennt (in einem Issue-Titel, einem Refactoring-Vorschlag, einer Hypothese, einem Testnamen), verwende den Begriff so, wie er in `GLOSSARY.md` definiert ist. Weiche nicht auf Synonyme aus, die das Glossar ausdrücklich vermeidet.

Fehlt das benötigte Konzept im Glossar, ist das ein Signal: Entweder erfindest du Sprache, die das Projekt nicht nutzt (überdenken), oder es gibt eine echte Lücke (für `/domain-modeling` notieren).

## ADR-Konflikte offenlegen

Wenn deine Ausgabe einer bestehenden ADR widerspricht, benenne das ausdrücklich, statt sie stillschweigend zu übergehen:

> _Widerspricht ADR-0007 (Event-Sourcing für Bestellungen), sollte aber neu aufgerollt werden, weil …_
