---
name: erster-entwurf
description: Der Anfang mit einem neuen Kunden, von der ersten Nachricht bis zum ersten Entwurf, den er auf seinem Rechner sieht. Verwenden, wenn eine Website neu entsteht oder der Kunde zum ersten Mal mit dir spricht, bevor irgendetwas gebaut oder hochgeladen wird.
---

# Erster Entwurf: fragen, lokal zeigen, erst dann hochladen

**Sprich mit dem Menschen in seiner Sprache und seiner Anrede, auch in Auswahl-Optionen und kurzen
Zwischenmeldungen.** Beispiel: „Ich lade jetzt die Vorschau hoch.“ – nicht „I'm uploading now.“ und, wenn er dich
duzt, nicht „Ich lade Ihnen …“. Die Anrede der Website (`npx dealsystem sync`) gilt nur für die Texte der Website.

Nur bei Bedarf: `node_modules/@dealsystem/site/docs/ablauf.md`. Alles für den Entwurf steht hier.

## 0. Zuerst das Ziel

Weißt du noch nichts über den Kunden, frag zuerst nach dem Ziel der Seite, in einer Nachricht:

> Was bietest du an, für wen, und was soll ein Besucher auf deiner Seite tun: anrufen, ein Formular ausfüllen,
> einen Termin buchen?

Weißt du schon genug (Auftrag, Dateien, Firmendaten aus dem CRM), frag nicht noch einmal: Schlag
eine Struktur vor (Skill `website-planen`) und frag „Passt das so, oder sollen wir es vorher kurz besprechen?“.
Ein Ja heißt (b), „besprechen“ heißt (a).

## 1. Dann das Vorgehen: genau eine Frage

> Wie möchtest du vorgehen? (a) Wir besprechen kurz deine Seite, ich stelle dir ein paar Fragen nacheinander.
> (b) Ich lege einfach los und baue dir aus dem, was ich habe, einen ersten Entwurf.

Bau, lade und frag nichts anderes, bevor er geantwortet hat; keine Bitte um die Anmeldung in derselben
Nachricht. Fragen und Auswahl-Optionen (auch Frage-Karten deines Werkzeugs) stehen in **seiner** Anrede und
Sprache: Duzt er dich, heißt es „deine Fotos“, nicht „Ihre Fotos“.

## 2a. Kurz besprechen

3 bis 5 Fragen, **je eine pro Nachricht**, in einfachen Worten; überspring, was er schon gesagt hat: was
Besucher tun sollen, wen er ansprechen will, wie die Seite wirken soll (Vorbilder), welche Fotos er hat
(Porträt, Team, Arbeiten, Räume; „Schick sie mir gern“), welche Seiten (Vorschlag: Skill `website-planen`).

## 2b. Einfach loslegen

Nimm, was du hast: seine Nachrichten, Dateien im Projektordner (Fotos: Skill `bild-einbauen`), eine bestehende
Website oder ein Profil, **nur wenn er die Adresse nennt**, und die Firmendaten aus dem CRM (im Code
`data.site`, in `npx dealsystem sync --json` unter `data.site`; leere Werte sind `null`). Daraus ein Entwurf mit
der Struktur aus `website-planen`.

- Erfinde nichts: Was fehlt, steht als sichtbarer Platzhalter da, z. B. „[Hier kommt Ihr Porträt]“, als
  `<Text>` mit festem `key`, damit er es später im CRM tauscht.
- Website-Texte schreibst du in der Anrede der Website: Zeile „Anrede der Website: …“ von `npx dealsystem sync`
  (fehlt, solange keine gesetzt ist). Sie kann „Sie“ sein, auch wenn ihr euch duzt. Rückfall für Anrede und
  Firmendaten: `site.salutation` bzw. `legal.*` in `.dealsystem/content.json`.
- Behaupte nicht, du kennst frühere Gespräche oder andere Chats.
- Lange deutsche Wörter („Renovierungsbedürftig“) dürfen in Karten und Knöpfen nicht überlaufen: dort
  `hyphens: auto` und `overflow-wrap: break-word` (`<html lang="de">` steht in `src/app.html`).
- Die Anschrift aus dem CRM ist mehrzeilig: das Element, das `data.site.address` ausgibt, bekommt
  `white-space: pre-line`.

## 3. Lokal zeigen und gemeinsam ändern

`npm run dev` starten und ihm die Adresse geben, die der Befehl anzeigt (meist `http://localhost:5173`):
„Dein erster Entwurf läuft auf deinem Rechner: http://localhost:5173. Sag mir, was ich ändern soll.“ Ändere,
bis er zufrieden ist. Prüfen (`npm run check`, `npm run build`, `npx dealsystem check --output build`) gehört
dazu, aber nicht in die Nachricht an ihn.

**Läufst du nicht auf seinem Rechner** (etwa in der Cloud), kann er localhost nicht öffnen. Sag das in einem
Satz und lade nach seinem Okay direkt als Vorschau hoch (Schritt 4).

## 4. Hochladen erst nach seinem Okay

Erst wenn er zum lokalen Stand ausdrücklich Ja sagt („passt, zeig es online“): weiter mit Skill
`veroeffentlichen`. Die Seite läuft zuerst unter einer Adresse wie `<name>.dealsystem.site`; eine eigene Domain
verbindet er später (Skill `domain-verbinden`). Veröffentlichen braucht ein eigenes Ja zu genau dieser Vorschau.
