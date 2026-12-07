# Der Buchtext bekommt Alexandrias eigene Gestaltung, Schriften kommen aus Fontsource-Paketen

Die Leseansicht zeigt jedes **Buch** in derselben ruhigen Gestaltung wie der Prototyp: Literata, helle Farben, begrenzte Zeilenlänge, Zeilenhöhe 1,5. Dafür bekommt das Dokument jedes Abschnitts ein eigenes Stylesheet (`src/renderer/src/reader/book-styles.ts`), das Schrift, Farben, Schriftgrößen und Zeilenabstände des Buchs übersteuert. Die Struktur des Buchs bleibt: Kursiv, Fett, Überschriften (in eigenen Größen), Einrückungen, Absatzabstände, Ausrichtung, Bilder.

Die Regeln stehen in einer CSS-Kaskadenebene (`@layer`) und sind `!important`. Wichtige Regeln in einer Ebene schlagen jede wichtige Regel außerhalb von Ebenen, gleich wie spezifisch sie ist. So kann auch ein Buch mit eigenen `!important`-Regeln die Gestaltung nicht aufbrechen, ohne dass Alexandria die Stylesheets des Buchs umschreiben muss.

Literata und Inter kommen als npm-Pakete von Fontsource (`@fontsource-variable/literata`, `@fontsource-variable/inter`, beide SIL Open Font License) und werden beim Bauen in die App gepackt. Nach `npm install` lädt die App keine Schrift aus dem Internet; die Content-Security-Policy (`font-src 'self' data: blob:`) verhindert das auch für Schriften, die ein Buch aus dem Netz laden will. Die Abschnitte sind `blob:`-Dokumente und sehen die Schriften der App nicht. Deshalb übernimmt das Stylesheet der Abschnitte die `@font-face`-Regeln von Literata aus den Stylesheets der App, mit absoluten URLs. Ebenso liest es Farben, Schrift, Schriftgröße und Zeilenhöhe aus den Variablen der App (`--ink`, `--book`, `--book-size`, `--book-leading` in `styles.css`), damit diese nur an einer Stelle stehen.

## Considered Options

- **Schriftdateien selbst ins Repo kopieren:** Verworfen. Fontsource liefert dieselben Dateien samt Unterteilung nach Schriftsystemen (`unicode-range`) und Lizenz, versioniert über `package-lock.json`. Eigene Kopien müsste jemand von Hand aktuell halten.
- **Die Stylesheets des Buchs beim Laden entfernen oder umschreiben:** Verworfen. Damit gingen auch Einrückungen, Ausrichtung und Abstände verloren, die zur Struktur gehören, und das Umschreiben fremden CSS ist fehleranfällig.
- **Übersteuern nur mit `!important`, ohne Kaskadenebene:** Verworfen. Ein Buch mit spezifischeren `!important`-Regeln würde gewinnen.
- **Literata als `data:`-URL in den Code einbetten:** Verworfen. Vergrößert das Skript um alle Schnitte, auch die, die ein Buch nie braucht; mit `unicode-range` lädt der Browser nur die nötigen.

## Konsequenzen

- Darstellungseinstellungen (Schriftgröße, Themes) sind nicht im MVP. Kommen sie, ändern sie die Variablen der App, und das Stylesheet der Abschnitte übernimmt sie.
- Klassen eines Buchs, die nur über die Schriftgröße auffallen (z. B. ein Absatz in Kapitälchen-Größe), erscheinen in normaler Größe. `small`, `sub`, `sup` und Code behalten ihre Größe.
- Links im Buch verlassen ihren Abschnitt nie: Die Leseansicht folgt internen Links selbst und gibt externe an den Hauptprozess, der nur `http`, `https` und `mailto` an das System weitergibt (`shell.openExternal`). Der Hauptprozess erlaubt Navigation nur für die `blob:`-Dokumente der Abschnitte, das Fenster selbst navigiert nie.
