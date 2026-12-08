---
name: aktualisieren
description: Das SDK und die CLI eines bestehenden Website-Projekts auf den neuesten Stand bringen, auch über eine Hauptversion hinweg (z. B. von 0.2 auf 1.0). Verwenden, wenn eine Meldung zum Aktualisieren rät (`STR-006`, `client_outdated`, „Diese CLI ist zu alt“) oder der Kunde es wünscht.
---

# SDK aktualisieren

Nachschlagen: `node_modules/@dealsystem/site/docs/upgrade.md` (nach dem Aktualisieren lesen: Es steht die
Fassung der neuen Version dort).

1. Ist das Projekt schon ein Git-Repository und `git` nutzbar, zuerst den aktuellen Stand committen. Auf dem
   Mac nur, wenn `xcode-select -p` gelingt und unter dem genannten Pfad `usr/bin/git` liegt; sonst kein `git`
   aufrufen (macOS startet sonst einen minutenlangen Download). Ohne Git ist das kein Problem: Jede
   hochgeladene Version liegt im CRM.
2. `npx dealsystem@latest upgrade`. Der Befehl installiert die neuesten Pakete, stellt `svelte.config.js`,
   `vite.config.ts` und die Agenten-Dateien her und prüft danach. Er nennt die Versionen vorher und nachher.
   Scheitert `npm install`, ist nichts geändert: Fehlermeldung lesen, beheben, erneut.
3. Hat sich die Hauptversion geändert (`0.2.x → 1.0.0`), lies `upgrade.md` ganz und setze jeden Schritt für
   diese Version um. Für 1.0 sind das vor allem: `privacyHref` und einen eigenen Datenschutz-Satz am Formular
   entfernen, einen eigenen `<link rel="canonical">` entfernen, `aliases` an Slots in `renamedFrom` umbenennen.
   Auswahlwerte (`options`) lässt du, wie sie sind, außer der Kunde will eine Beschriftung ändern.
4. Prüfen: `npm run check`, `npm run build`, `npx dealsystem check --output build`. Alles beheben, bis die
   Ausgabe mit „Prüfung bestanden: Quelltext und fertige Seite geprüft“ endet. `upgrade` zählt Warnungen nur;
   die Einzelheiten nennt dieser `check`.
5. Ändere beim Aktualisieren nichts am Inhalt oder an Schlüsseln (`key`, Formular-, Sammlungs- und Feldnamen).
   Was im CRM schon Daten hat, bleibt sonst liegen (`MAN-001`). Muss doch etwas umbenannt werden: beim neuen
   Namen `renamedFrom: 'alter-name'`.
6. Hochladen und veröffentlichen wie im Skill `veroeffentlichen`: neue Vorschau zeigen, auf sein ausdrückliches
   Ja warten. Die Live-Seite bleibt bis dahin, wie sie war.

Dem Kunden sagst du in einem Satz, dass du die Technik der Seite auf den neuesten Stand gebracht hast und er sich
die Vorschau ansehen soll. Versionsnummern und Befehle nennst du ihm nicht.
