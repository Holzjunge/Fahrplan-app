# Fahrpläne

Abfahrten und Verbindungen für Köln, Bonn und Umgebung, mit Live-Verspätungen von Deutscher Bahn, KVB, SWB und den übrigen Unternehmen im VRS. Die App läuft im Browser und lässt sich auf dem Handy zum Startbildschirm hinzufügen.

## Funktionen

- Linienplan Köln–Bonn als Startseite: Haltestelle antippen, Abfahrten sehen
- Haltestellen mit den eigenen Linien und Richtungen merken, Strecken von A nach B merken
- Abfahrtstafel mit Verspätung, Gleis oder Steig, Ausfällen und Linienfarben, aktualisiert sich jede Minute
- Filter nach Bahn, KVB, SWB und übrigem VRS
- Weitere Halte einer Fahrt durch Antippen
- Verbindungssuche mit Abfahrts- oder Ankunftszeit
- Gemerkte Haltestellen (bleiben nur auf dem Gerät) und Haltestellen in der Nähe

## Starten

Node.js 22 oder neuer, keine Abhängigkeiten:

```sh
npm start   # http://localhost:8080
npm test
```

Der Ordner `app/` ist die fertige Website und braucht keinen Build.

## Datenquelle

Alle Daten kommen über [Transitous](https://transitous.org), eine freie Auskunft, die unter anderem den bundesweiten DELFI-Datensatz nutzt. Ein API-Key ist nicht nötig. Die [Nutzungsregeln](https://transitous.org/api/) verlangen quelloffenen Code, nicht kommerzielle Nutzung, sparsame Abfragen und einen sichtbaren Link zu den Quellen.

Direkte Zugänge, falls Transitous einmal nicht reicht:

| Anbieter | Zugang |
| --- | --- |
| Deutsche Bahn | [DB API Marketplace](https://developers.deutschebahn.com): Konto anlegen, Anwendung erstellen, „Timetables“ abonnieren. Liefert Client-ID und API-Key. |
| VRS (enthält KVB und SWB) | [Open-Data-Service](https://www.vrs.de/en/future-mobility/for-companies/open-data-service): Nutzungsvereinbarung mit Projektbeschreibung, Kontakt api@vrs.de. Fahrplandaten ohne Echtzeit sind frei. |

Diese Schlüssel gehören nicht in `app/`, weil dort alles öffentlich lesbar ist. Sie bräuchten einen kleinen Server dazwischen.

## Schrift

Barlow Semi Condensed, SIL Open Font License, siehe `app/fonts/OFL.txt`.

## Veröffentlichung und Lizenz

Jede Änderung auf `main` wird getestet und auf https://holzjunge.github.io/Fahrplan-app/ veröffentlicht. Der Code steht unter der MIT-Lizenz.
