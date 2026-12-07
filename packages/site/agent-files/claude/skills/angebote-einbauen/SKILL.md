---
name: angebote-einbauen
description: Angebote, Referenzen, Projekte, Stellen oder andere wiederkehrende Inhalte aus dem DealSystem-CRM auf der Website anzeigen, als Liste und als Detailseite. Verwenden, wenn der Kunde Inhalte zeigen will, die er im CRM pflegt.
---

# Angebote und andere Sammlungen einbauen

Nachschlagen: `node_modules/@dealsystem/site/docs/inhalte.md`, `konfiguration.md`.

Der Starter enthält die Sammlung `angebote` mit Liste (`src/routes/angebote/`) und Detailseite
(`src/routes/angebote/[slug]/`). Nimm sie als Vorlage.

1. Die Sammlung steht in `dealsystem.config.ts` unter `collections`: Schlüssel, `label`, `route` mit
   `:slug`, `indexRoute` und die `fields`. Bilder sind Felder vom Typ `image` oder `gallery`. Zahlen (Preis,
   Zimmer, Fläche, Baujahr) sind `type: 'number'`, nie `text` (`QUA-012`); Einheit und Tausenderpunkte kommen
   erst in der Ausgabe dazu. Ein bestehendes Feld mit Einträgen stellst du nur nach Rücksprache um: Die alten
   Werte kommen als Text, bis der Kunde im CRM eine Zahl einträgt; die Ausgabe muss beides zeigen können
   (`typeof`-Prüfung wie `preisText()` in `src/lib/preis.ts`). Ein Feld vom Typ `file` nimmt nur PDF; ein
   Video lässt sich im CRM nicht hochladen. Für ein Video je Eintrag nimm ein
   Feld vom Typ `url` für den YouTube- oder Vimeo-Link und gib es mit `<Embed>` aus (Skill `extern-einbinden`).
2. Nach einer Änderung an den Feldern: `npx dealsystem sync`. Der Befehl meldet, wo CRM und Konfiguration
   voneinander abweichen. Scheitert er, weil du nicht angemeldet bist oder DealSystem nicht erreichbar ist,
   mach trotzdem weiter bis Schritt 8 und bitte erst danach um die Anmeldung.
3. Geladen wird nur in `+page.server.ts` mit `export const prerender = true`:
   `getCollection('angebote')` für die Liste, `getEntry('angebote', params.slug)` für die Detailseite.
4. Die Detailseite exportiert `entries = collectionEntries('angebote')`, damit für jeden Eintrag eine Seite
   entsteht.
5. Ausgabe: Texte normal als `{angebot.data.titel}`, formatierter Text mit
   `<RichText content={angebot.data.beschreibung} />`, Bilder mit `<MediaImage media={angebot.media.bilder[0]} />`.
   Bilder stehen unter `media`, nicht unter `data`. Auswahlfelder (`select`) speichern den technischen
   `value`; für die Anzeige `optionLabel(feld, angebot.data.status)` aus `@dealsystem/site`.
6. Rechne damit, dass es keine Einträge gibt: Zeig dann einen freundlichen Hinweis statt einer leeren Liste.
7. Die Inhalte selbst pflegt der Kunde im CRM unter Eigene Website → Inhalte. Leg keine Beispiel-Angebote im
   Code an. Ändert er dort etwas, erneuert DealSystem die Seite von selbst.
   Eine Sammlung oder ein Feld umbenennen: beim neuen Namen `renamedFrom: 'alter-name'`, sonst bleiben die
   Einträge unter dem alten Namen liegen (Warnung `MAN-001` beim Hochladen). `renamedFrom` bleibt im Code stehen;
   der alte Name ist so lange für Neues gesperrt.
8. Prüfen: `npm run check`, `npm run build`, `npx dealsystem check --output build`. Das geht ohne Anmeldung.
   „Geprüft“ sagst du dem Kunden nur, wenn die Ausgabe mit „Prüfung bestanden: Quelltext und fertige Seite
   geprüft“ endet.
