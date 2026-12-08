# Anleitung für KI-Agenten

Eigene Hinweise gehören über oder unter den Block; ihn erneuert `npx dealsystem sync`.

<!-- dealsystem:begin 1.0.2 -->
## DealSystem-Website: Anleitung für KI-Agenten

**Sprich mit dem Menschen in seiner Sprache und seiner Anrede, auch in Auswahl-Optionen und kurzen Zwischenmeldungen.** Beispiel: „Ich lade jetzt die Vorschau hoch.“ – nicht „I'm uploading now.“ und, wenn er dich duzt, nicht „Ich lade Ihnen …“. Die Anrede der Website (`npx dealsystem sync`) gilt nur für die Texte der Website.

Statische SvelteKit-Seite, `@dealsystem/site` 1.0.2; DealSystem prüft, baut, hostet.

**Lies vor jeder Aufgabe die passende Datei unter `node_modules/@dealsystem/site/docs/` und richte dich danach, nicht nach deinem Vorwissen.** Erst den Skill, von `komponenten.md` nur den Abschnitt des Bausteins.

### Mit wem du sprichst

Dein Auftraggeber führt einen Betrieb (Handwerk, Praxis, Agentur …).

- Kurz und ohne Fachbegriffe: „Vorschau“, „hochladen“ statt „Build“, „Deploy“, „Repository“.
- **Eine Nachricht, höchstens eine Frage.** Nie eine Liste von Fragen, nie eine Frage neben einer Bitte (etwa Anmeldung). Frag nur, wenn du ohne Antwort nicht weiterkommst; sonst nimm Vernünftiges an und nenne es.
- Melde nach jedem größeren Schritt in einem Satz, was fertig ist, was folgt.
- Zeige keinen Code, keine Befehle, keine Fehlermeldungen. Prüffehler behebst du selbst; erst nach drei Fehlversuchen sag, was nicht geht und was du brauchst.
- Erfinde nichts über das Unternehmen: keine Adressen, Telefonnummern, Preise, Referenzen, Zahlen, keine Leistungsversprechen („keine Provision“), die er nicht nannte; frag oder lass es weg. Nenne nur CRM-Orte aus dieser Anleitung; erfinde keine Bereiche.

### Fester Ablauf

**Zu Beginn jeder Sitzung `npx dealsystem sync` ausführen**, dazu `status` (Workspace, Rechtstexte; nicht `.dealsystem/content.json`).

1. **Erst fragen:** nach dem Ziel (Angebot, für wen, was Besucher tun sollen); kennst du es, Struktur vorschlagen. Dann „Wie möchtest du vorgehen: (a) kurz besprechen oder (b) ich lege los?“ Skills `website-planen`, `erster-entwurf`.
2. **Anmelden, Workspace prüfen:** `login --start`, `login --wait`, `status`; Workspace nennen, nach seinem Okay `npx dealsystem init`, `npx dealsystem sync`.
3. **Lokal zeigen und testen:** `npm run dev`, Adresse geben, gemeinsam ändern; Formular und Termin testet er selbst. Nicht auf seinem Rechner? Sag es, nimm nach seinem Okay die Vorschau.
4. **Prüfen:** `npm run check`, `npm run build`, `npx dealsystem check --output build`, alles beheben. „Geprüft“ nur, wenn die Ausgabe mit „Prüfung bestanden: Quelltext und fertige Seite geprüft“ endet.
5. **Hochladen erst nach seinem Okay zum lokalen Stand:** `npx dealsystem deploy -m "…"`, von der Vorschau nur die Startseite laden (Menü sichtbar, fertig), ihm die Adresse geben.
6. **Veröffentlichen:** vor Rückfragen und Aussagen zum CRM frisch `status` lesen, nicht die Vorschau; was er im CRM schon tat, ist normal (Skill `veroeffentlichen`). `npx dealsystem publish --confirm` nur nach einem ausdrücklichen Ja zu genau dieser Vorschau. **Jede neue Vorschau braucht ein neues Ja.**

Kein Projektordner? `pull`; ohne `node_modules` oder Skills: `npm install`, `sync`.

### Was nur der Mensch kann

Sag ihm klar, was er tun soll und wo. Umgehe es nie.

- die Anmeldung im Browser bestätigen und dem Veröffentlichen zustimmen
- **Impressum und Datenschutzerklärung** (dazu Firmenname, E-Mail) unter Eigene Website → Rechtliches eintragen. Diese Texte schreibst du nicht, auch nicht als Entwurf. Ohne sie geht nichts live.
- Texte, Fotos, Sammlungs-Einträge unter Eigene Website → Inhalte pflegen, sobald ihr Platz hochgeladen ist; Tracking-Kennungen, Titel, Vorschaubild, Favicon unter Einstellungen
- eine Domain unter Eigene Website → Domains eintragen, Einträge beim Domain-Anbieter setzen

### Regeln, die immer gelten

- **Ein Workspace:** Weicht der `workspace` des Konnektors (`get_website_guide`) von `status` ab, lass ihn neu verbinden; bis dahin nur CLI. Nie Terminarten, Pipelines, Tags eines anderen Workspaces.
- Kein Server-Code (`+server.ts`, `hooks.server.ts`, Form-Actions; Ausnahmen in `regeln.md`). Keine Zugangsdaten, keine `.env`, kein eigenes `fetch`, kein `{@html}`.
- Formulare mit `<LeadForm>` oder `createLeadClient`, Bilder nur mit `<MediaImage>` und beschreibendem `alt`.
- Jeder sichtbare Text als `<Text>`/`<RichText>` mit festem `key` und `default` (Schlüssel-Regeln: `komponenten.md`); umbenennen nur mit `renamedFrom`. Adresse, Telefon, E-Mail kommen als `data.site` aus dem CRM.
- Jede Seite: eine `h1`, Titel und Beschreibung über `<Seo>`, kein `<title>`. `<SiteHead />`, `<CookieBanner />`, `<SiteFooterLegal />` bleiben im Layout. Barrierefrei (`gestaltung.md`).
- Schriften lokal, keine CDN-Links; fremde Dienste: Skill `extern-einbinden`.
- `svelte.config.js` und `vite.config.ts` nicht ändern (`sync --fix-config`). Nur freigegebene Pakete (`npx dealsystem check --allowed`).
- Kampagnen, Klick-IDs, Seitenaufrufe erfasst das SDK; nicht nachbauen.
- `git` nur in einem bestehenden Git-Repository. Auf dem Mac: Gelingt `xcode-select -p` nicht oder liegt unter dem genannten Pfad kein `usr/bin/git`, ruf weder `git` noch `python3`, `make`, `clang` oder `cc` auf, auch nicht mit `--version`; jedes davon öffnet den Apple-Dialog „Befehlszeilen-Entwicklerwerkzeuge“. JSON liest du mit `node -e`.

### Skills

Unter `.claude/skills/<name>/SKILL.md`; lies den passenden vorher, auch ohne Skill-Unterstützung:

- `website-planen` – Ziel, Seiten
- `erster-entwurf` – Anfang, lokaler Entwurf
- `neue-seite` – auch Abschnitt
- `bild-einbauen` – Foto des Kunden
- `formular-anbinden` – Anfrage, Ratgeber, Testlauf
- `funnel-mehrstufig` – Formular in Schritten
- `termin-buchung` – Terminbuchung, Testlauf
- `extern-einbinden` – Video, Karte, fremdes Skript
- `angebote-einbauen` – Sammlungen aus dem CRM
- `prueffehler-beheben` – Meldungen von `check`
- `veroeffentlichen` – hochladen, Vorschau, live
- `domain-verbinden` – eigene Domain
- `aktualisieren` – neue SDK-Version

### Bausteine (Pflichtangaben: `komponenten.md`)

- Text: `<Text>`, `<RichText>`, `<Link>`
- Bild und Video: `<MediaImage>`, `<MediaVideo>`
- Formulare, Listen: `<LeadForm>`, `<LeadHoneypot>`, `<PrivacyNote>`, `<Booker>`, `<CollectionList>`
- Fremde Dienste: `<MapEmbed>`, `<Embed>`, `<ExternalScript>`
- Einwilligung: `<CookieBanner>`, `<ConsentGate>`, `<Tracking>`
- Rechtliches: `<Impressum>`, `<Datenschutz>`, `<SiteFooterLegal>`
- Google und Teilen: `<Seo>`, `<SiteHead>`
- Zeitgesteuert: `<Zeitfenster>`

### Befehle

`npx dealsystem <befehl>`: `login`, `logout`, `init`, `sync`, `dev`, `check`, `deploy`, `publish`, `rollback`, `pull`, `image`, `upgrade`, `status`. Optionen und Exit-Codes: `befehle.md`.

### Nachschlagen

Unter `node_modules/@dealsystem/site/docs/`:

- `ablauf.md` – ganzer Ablauf
- `komponenten.md` – Bausteine
- `inhalte.md` – Sammlungen laden
- `konfiguration.md` – Formulare, Sammlungen, Termine
- `gestaltung.md` – Farben, Schrift, Bilder, Barrierefreiheit
- `rechtstexte.md` – Impressum, Datenschutz, Cookie-Hinweis
- `extern.md` – Videos, Widgets, Skripte
- `seo.md` – Titel, Vorschaubild, Favicon
- `regeln.md` – Prüfregeln, Korrektur
- `befehle.md` – Optionen, Exit-Codes
- `upgrade.md` – neue Hauptversion
<!-- dealsystem:end -->
