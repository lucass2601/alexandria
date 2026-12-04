# Die Buch-ID stammt aus der Kennung in der EPUB-Datei

Notizordner und Lesefortschritt hängen an einer Buch-ID, nicht an Dateiname oder Dateiinhalt. Die Buch-ID ist die eingebettete Kennung der EPUB-Datei (`dc:identifier`, meist ISBN oder UUID). So bleiben Notizen erhalten, wenn eine Datei umbenannt oder durch eine korrigierte Fassung mit derselben Kennung ersetzt wird. Fehlt die Kennung, vergibt Alexandria beim ersten Einlesen selbst eine ID und erkennt die Datei über ihren Fingerabdruck wieder.

## Konsequenzen

- Eine neue Ausgabe mit anderer Kennung gilt als neues Buch. Eine Funktion „mit bestehendem Buch verknüpfen“ ist für später vorgesehen.
- Ein reiner Datei-Hash als ID wurde verworfen, weil jede Änderung am Inhalt die Verbindung zu den Notizen zerreißen würde.
