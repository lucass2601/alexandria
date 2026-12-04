# KI läuft über das lokal installierte Claude Code statt über einen API-Key

Die KI-Funktionen rufen das auf dem Rechner installierte und angemeldete Claude Code im Headless-Modus auf (`claude -p`, ohne Werkzeuge, Nachfragen in derselben Sitzung). Abgerechnet wird damit über das Abo des Nutzers und nicht nach Verbrauch. Der Projektinhaber lehnt eine Abrechnung nach Verbrauch ab, und Alexandria ist vorerst ein persönliches Werkzeug. Alexandria speichert keinerlei Zugangsdaten. Wer das Open-Source-Repo klont, nutzt automatisch sein eigenes Claude Code.

## Considered Options

- **API-Key mit Abrechnung nach Verbrauch:** Das ist der offiziell vorgesehene Weg für eigene Apps und wäre für wenige Cent pro Anfrage zu haben, wurde aber wegen der Abrechnung nach Verbrauch abgelehnt.
- **Lokales Modell (Ollama):** Kostenlos und offline, aber mit der vorhandenen Grafikkarte (6 GB) nur kleine Modelle mit deutlich schwächeren Erklärungen.

## Konsequenzen

- Laut Anthropic dürfen Drittanbieter keinen claude.ai-Login für ihre Produkte anbieten. Dieser Weg ist deshalb nur für die persönliche Nutzung gedacht, und das README weist darauf hin. Soll Alexandria weitergegeben werden, braucht es einen anderen Anbieter.
- Von Anfang an gibt es eine Schicht für KI-Anbieter, damit Ollama oder ein API-Key später ohne Umbau eingehängt werden können.
- Jede Antwort hat einige Sekunden Startverzögerung und zählt gegen die Limits des Abos.
