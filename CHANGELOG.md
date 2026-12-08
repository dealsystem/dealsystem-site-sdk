# Änderungen

Frühere Versionen sind in den Release-PRs beschrieben (bis 0.2.6, #21).

## 1.0.2

Patch ohne Vertragsänderung. Befunde aus dem Video-Dreh (frischer Mac, Claude Code, SDK 1.0.1).

### dealsystem (CLI)

- **`status` nennt die Terminbuchungen** aus dem CRM: je Schlüssel die zugeordnete Buchungsseite und „buchbar“,
  sonst den Grund (keine Buchungsseite zugeordnet, im CRM ausgeschaltet, Buchungsseite ausgeschaltet, App „Termine“
  aus). `--json` additiv: `data.bookings` (`null` = Stand unbekannt oder keine Seite gewählt). Liefert der Server den Stand nicht (älterer
  Core, 401/403/404, Netzfehler), steht „Terminbuchungen: unbekannt“; `status` bricht deshalb nie ab. Quelle:
  `GET /api/v1/websites/{id}/bookings`.

### @dealsystem/site (Agenten-Dateien, Docs, Vorlage)

- **Sprache und Anrede des Menschen als erste Regel** ganz oben im AGENTS.md-Block und in den Skills des Ablaufs
  (`website-planen`, `erster-entwurf`, `veroeffentlichen`, `aktualisieren`, `domain-verbinden`,
  `termin-buchung`, `formular-anbinden`), mit Beispiel; die frühere Formulierung weiter unten ist ersetzt.
- **Kein Apple-Dialog durch andere Platzhalter:** Auf dem Mac ohne `xcode-select -p` oder ohne `usr/bin/git` darunter
  weder `git` noch `python3`, `make`, `clang` oder `cc`, auch nicht mit `--version`; JSON mit `node -e`. Eine Regel
  überall (AGENTS.md, Skill `aktualisieren`, `ablauf.md`).
- **Vorschau nach dem Hochladen:** höchstens die Startseite laden (lädt, Menü sichtbar), kein Durchklicken; ersetzt
  „nur kurz prüfen“.
- **Aussagen zum Stand im CRM** (Terminbuchung, Live-Version, Domain, Rechtliches) nur nach frischem
  `npx dealsystem status`; Vorschau und `npm run dev` beweisen nichts. `termine.md` und Skill `termin-buchung`
  erklären, wann `<Booker>` „zurzeit nicht verfügbar“ zeigt.

## 1.0.1

Patch ohne Vertragsänderung. Befunde aus dem zweiten Kunden-Durchlauf (frischer Mac, Claude Code, SDK 1.0.0).

### create-dealsystem-site

- **Kein Apple-Dialog mehr auf einem frischen Mac.** `/usr/bin/git` ist ohne Command Line Tools ein Platzhalter, der
  schon bei `git --version` den Installer öffnet. Der Starter prüft auf macOS zuerst ohne Dialog (`xcode-select -p`,
  `<Pfad>/usr/bin/git`, sonst der erste `git` im PATH außerhalb von `/usr/bin`, auch per Datei-Kennung) und
  überspringt Git sonst still: „Git ist auf diesem Mac nicht eingerichtet; für die Website nicht nötig.“ Linux und
  Windows unverändert.

### dealsystem (CLI)

- **`deploy`/`status` sagen, warum welche Version live ist:** „Hochgeladen: Vorschau von Version M – <Adresse>. Noch
  nicht live.“, „Live ist Version N unter … (<Anlass>)“ mit dem Anlass aus dem CRM (hochgeladener Stand /
  automatisch mit den Inhalten aus dem CRM neu gebaut / Texte im CRM geändert), dazu „Live-Schalten, Domain und
  Inhalte im CRM ändert der Inhaber selbst; … Das ist normal.“ `--json` additiv: `data.site.liveVersionTrigger`.
  Die Versionsliste von `status` markiert Live-Version und Herkunft.
- **`sync` nennt die Anrede der Website** („Anrede der Website: Sie.“ bzw. „… du.“) und gibt mit `--json`
  additiv `data.site` aus (`name`, `primaryHost`, `locale`, `salutation`, `company`, `email`, `phone`, `address`).
- **`upgrade`** zählt Warnungen nur noch (Einzelheiten nennt `check --output build`); Fehler und herabgestufte
  Warnungen stehen weiter einzeln da.
- Steuerzeichen aus Server-Texten (Anlass, Versionsliste, Build-Log) werden vollständig entfernt, auch C1/`\u009b`.

### @dealsystem/site (Agenten-Dateien, Docs, Vorlage)

- Kein `git` auf einem Mac ohne Befehlszeilen-Werkzeuge; Git ist für die Website nicht nötig.
- Mit dem Menschen in seiner Sprache und Anrede, auch in Auswahl-Optionen und Zwischenmeldungen; Website-Texte in der
  Anrede der Website.
- Vor Rückfragen `deploy`-Ausgabe bzw. `status` lesen; Änderungen des Inhabers im CRM neutral zusammenfassen.
- Vorschau nach dem Upload nur kurz prüfen.
- Lange Wörter umbrechen (`hyphens: auto`, `overflow-wrap: break-word`; Vorlage `app.css`, `BewertungFunnel`),
  Anschrift mehrzeilig (`white-space: pre-line`).
- Docs nur bei Bedarf lesen, von `komponenten.md` nur den Abschnitt des Bausteins (weniger Kontext).
- Bestandsprojekte bekommen die geänderten Skills über `npx dealsystem sync` bzw. `upgrade`.

## 1.0.0

### @dealsystem/site

Ab 1.0 gilt SemVer. Vertrag mit dem Core: `docs/entscheidungen/self-service-vertrag.md` im Core-Repo.

- **Manifest Fassung 2** (`manifestVersion: 2`) mit `reads: { snapshot: [1] }`: welche Fassungen des
  Inhalts-Schnappschusses das SDK lesen kann. Auswahlwerte stehen dort immer als `{ value, label }`, `renamedFrom`
  immer als Liste (fehlt, wenn es keine früheren Namen gibt). Ein Core, der nur Fassung 1 kennt, nimmt Uploads dieses
  SDK nicht an.
- **Auswahlwerte `{ value, label }`:** `options` an Formular- und Sammlungsfeldern nimmt neben der Kurzform
  (`'Wohnung'`, Wert = Beschriftung) Objekte an: `{ value: 'efh', label: 'Einfamilienhaus' }`. `value`: Kleinbuchstaben,
  Ziffern, `_` und `-`, höchstens 64 Zeichen; `label` 1 bis 200 Zeichen; Werte je Feld eindeutig, höchstens 100
  (sonst `STR-005`). `<LeadForm>` zeigt `label` und sendet `value`; `EntryData` und `LeadValues` liefern den Wert (als
  Union der Werte, wenn die Konfiguration registriert ist). Neu exportiert: `optionLabel(field, value)` und
  `normalizeOptions()`.
- **Umbenennen mit `renamedFrom`** an Formular, Formularfeld, Buchung, Sammlung und Sammlungsfeld (Name oder Liste).
  Das CRM zieht Einstellungen, Zuordnungen und Einträge mit, sobald die Version live ist. Bis dahin löst das SDK beim
  Lesen selbst auf: `getCollection`, `getEntry`, `collectionEntries` und die Sitemap finden Einträge unter dem alten
  Sammlungs-Schlüssel und Werte unter alten Feldnamen; ein umbenanntes Formular trägt den Ein/Aus-Stand seines alten
  Schlüssels. Geprüft wird das Format wie bei den Schlüsseln, kein Verweis auf sich selbst, kein Name, den es noch
  gibt, kein alter Name für zwei neue (`STR-005`).
- **Slots: `renamedFrom` statt `aliases`** an `<Text>`, `<RichText>`, `<Link>` und `<MediaImage key>`. `aliases` wirkt
  weiter (veraltet); im Manifest stehen beide zusammen unter `aliases`. Wie bei Formularen und Sammlungen bricht der
  Build ab, wenn ein früherer Schlüssel noch von einem anderen Slot genutzt wird oder bei zwei neuen steht.
- **Unbekannte `snapshotVersion`** bricht den Build ab: „Dieser Stand des SDK kennt den Inhalts-Schnappschuss nicht
  (Fassung X). Aktualisiere: npx dealsystem@latest upgrade“. Fehlt die Angabe (alte lokale Kopie), gilt Fassung 1.
- **Datenschutz-Hinweis fest** in `<LeadForm>` und `<Booker>` über dem Absenden, in der Anrede der Seite, mit Link auf
  `/datenschutz`, Marker `data-ds-privacy-note`. Nicht abschaltbar: `privacyHref` und die Texte `privacy` und
  `privacyLink` in `texts` gibt es nicht mehr (Booker: „… um Ihren Termin zu vereinbaren“).
- **`<PrivacyNote kind="lead" | "booking" />`** (neu): derselbe feste Datenschutz-Hinweis wie in `<LeadForm>` und
  `<Booker>` (Anrede der Seite, Link auf `/datenschutz`, Marker `data-ds-privacy-note`) für eigene Oberflächen mit
  `createLeadClient()` oder `createBookingClient()`. `<LeadForm>` und `<Booker>` nutzen ihn selbst.
- **Auswahltexte ohne Leerraum am Rand:** Eine Kurzform wie `'Wohnung '` oder ein `label` mit Leerzeichen am Rand
  oder Steuerzeichen ist ein Konfigurationsfehler. Der Core kürzt beides weg; der Wert im Formular passte sonst
  nicht mehr zum Manifest, und ein Pflicht-Select ließe jede Anfrage scheitern.
- **`<SiteHead>` setzt `<link rel="canonical">`** aus `PUBLIC_DEALSYSTEM_SITE_URL` und dem Pfad, ohne Abfrage und Anker,
  genau wie `og:url`. Nicht auf Fehlerseiten und ohne Adresse der Website.
- **`PUBLIC_DEALSYSTEM_API` darf ein Pfad derselben Seite sein** (`/_ds/api`): Anfragen gehen dann an
  `/_ds/api/api/site/v1/s/…`, `siteApiOrigin()` liefert `self`. Ohne Angabe bleibt `https://app.dealsystem.io`. Eine
  Angabe, die weder Adresse noch Pfad ist, bricht den Build ab.
- **Upload-Liste im Paket:** `@dealsystem/site/project.json` (`{ rootFiles, dirs }`), jetzt mit `CLAUDE.md`. Die CLI
  liest sie aus dem installierten SDK.
- **Vertrag** `site-api.v1.json` aus Core ca2122bf9 (#1056): Die Ort-Arten stehen in neuer Reihenfolge (aus einer
  Liste im Core); Werte, Felder und Grenzen sind gleich. Am Client ändert sich nichts.
- **Videos: YouTube oder Vimeo statt CRM.** Ins CRM lässt sich kein Video hochladen (Datei-Felder nehmen nur PDF).
  `extern.md`, `gestaltung.md`, `<MediaVideo>` und die Skills `extern-einbinden` und `angebote-einbauen` sagen
  jetzt: Der Kunde lädt das Video bei YouTube oder Vimeo hoch, der Agent bindet den Link mit `<Embed>` ein; je
  Sammlungs-Eintrag über ein Feld vom Typ `url`.
- `readSiteConfig` (`@dealsystem/site/config/static`) liefert je Sammlung jetzt auch die Felder (`name`, `type`,
  `label`), für `QUA-011`.

### dealsystem (CLI)

Ab 1.0 gilt SemVer; verlangt `@dealsystem/site ^1.0.0`. `--json` ändert sich nur additiv.

- **`npx dealsystem@latest upgrade`** (neu): installiert `@dealsystem/site@latest` und `dealsystem@latest` im
  Projekt, bewusst auch über eine Hauptversion hinweg (`--tag next` für Vorabversionen), und ruft danach die neu
  installierte CLI des Projekts mit `sync --fix-config` und `check` auf. Nennt die Versionen vorher und nachher und
  verweist auf `node_modules/@dealsystem/site/docs/upgrade.md`. Ruft die API nicht auf; `sync` läuft ohne
  Anmeldung oder Netz offline. `--json`: `{ tag, before, after, install, upgradeNotes, sync, check }`.
- **Kanal Core → CLI:** Jede Anfrage an DealSystem trägt `X-Dealsystem-Cli` und, falls im Projekt installiert,
  `X-Dealsystem-Sdk` (signierte Speicher-Adressen nicht). Hinweise aus dem Antwort-Header `X-Dealsystem-Notices`
  (base64url-JSON) gibt jeder Befehl am Ende aus, mit `--json` als `notices` (immer eine Liste); Unlesbares wird
  still verworfen. Jede `--json`-Antwort enthält `cliVersion`. `client_outdated` erkennt die CLI am Code:
  „Diese CLI ist zu alt … Aktualisiere: `npx dealsystem@latest upgrade`“. Ein `fix` des Servers geht der eigenen
  Tabelle vor.
- **`deploy` und `status` melden den Stand der Seite:** `data.site` mit `status`, `live`, `liveVersionNumber` (Nummer
  oder `null`), `legalMissing` und `publicUrl` (vom Core, bei älterem Core aus Hauptdomain bzw. Standard-Host). Der
  Text nennt die Hauptadresse und erwähnt Rechtstexte nur, wenn wirklich etwas fehlt. Bei `status` steht `site` wie
  bisher mit allen Angaben der Seite, dazu diese Felder; `site.liveVersion` bleibt das Objekt der Live-Version.
- **Hinweise des Servers zum Live-Stand:** `publish` und `rollback` zeigen die `warnings` der Antwort (z. B.
  `MAN-001`: ein Schlüssel mit Daten im CRM fehlt im Code, ohne `renamedFrom`) unter „Hinweise von DealSystem
  (keine Ablehnung)“, mit `--json` als `data.serverWarnings` (fehlt, wenn es keine gibt). `deploy` zeigt Warnungen
  der fertigen Version, die die lokale Prüfung nicht kennt (gleiche Regel, Datei und Meldung), genauso.
- **`X-Dealsystem-Sdk` nur mit gültiger Version:** Steht in der `package.json` des SDK keine SemVer-Version (Umbruch,
  Umlaut, `v`-Präfix), lässt die CLI den Header weg, statt jede Anfrage scheitern zu lassen.
- **`sync` stellt Skills und AGENTS.md-Block zuerst her**, vor dem Abruf aus dem CRM: Nach „Quellcode
  herunterladen“ oder auf einem neuen Rechner kommen sie auch dann zurück, wenn die Anmeldung fehlt (Exit-Code 3).
- **Upload-Liste aus dem SDK:** `deploy` und `check` lesen `@dealsystem/site/project.json` aus dem installierten SDK
  des Projekts; die eigene Liste (jetzt mit `CLAUDE.md`) gilt nur noch als Rückfall. Dateien direkt im
  Projektordner, die nicht mitgehen (ohne Punkt-Dateien), nennt `deploy` als Hinweis
  (`data.notUploadedRootFiles`).
- **`sync` rät zu `renamedFrom`:** Ein Formular, eine Sammlung oder ein Text, den es nur noch im CRM gibt, bekommt
  den Rat „schreib `renamedFrom` an den neuen Schlüssel“ statt „lege wieder an“ bzw. `aliases`, mit dem Satz, dass
  die Daten im CRM bleiben. Schlüssel, die per `renamedFrom` verbunden sind, zählen nicht als Abweichung.
- **Regelkatalog `dealsystem/check`:**
  - `runCheck({ lenient: true })` für Inhalts-Rebuilds: Fehler nicht harter Regeln werden Warnungen mit
    `downgraded: true` (Regel-ID und Meldung bleiben; im Text „Warnung, beim Hochladen ein Fehler“). Hart sind
    alle `SEC-*` und `BLD-*`, dazu `QUA-001`, `STR-001`, `STR-002` und `STR-006` (SDK-Bereich): Eigenschaft `hard` je Regel im Katalog,
    `isHardRule(id)`. `toBuildReportCheck` lässt `downgraded` weg.
  - `runCheck` liefert nach der Ausgabe-Prüfung `pages: [{ path, title, description }]` (ohne 404, nach Pfad
    sortiert, höchstens 500, Texte gekappt wie im Core, fehlende Angabe `null`), aus derselben Quelle wie
    `A11Y-008`. Fehlt bei Läufen nur über die Quelle. Neu exportiert: `PAGE_META_LIMITS`, Typ `PageMeta`.
  - Kein eigener Mindeststand mehr, wenn der Aufrufer `sdkRange` mitgibt (Build-Host: Uploads `>=1.0.0 <2.0.0`,
    Inhalts-Rebuilds `>=0.2.0 <2.0.0`). `DEFAULT_SDK_RANGE` für `npx dealsystem check` ist `>=1.0.0 <2.0.0`.
    `STR-006` rät zu `npx dealsystem@latest upgrade`.
  - **Neue Warnung `QUA-012`:** Ein Sammlungsfeld vom Typ `text`, dessen Name oder Label nach einer Zahl klingt
    (Preis, Kaufpreis, Miete, Zimmer, Fläche, Wohnfläche, Grundstück, Baujahr, Etage, Anzahl, qm, m2; als ganzer
    Wortteil oder am Ende eines Kompositums wie „Kaltmiete“), meldet: „Nutze `type: 'number'`, sonst lässt sich
    nicht nach … sortieren oder filtern.“ Nicht bei „Preisinfo“, „Preis-Hinweis“, „Preis auf Anfrage“ oder
    „Badezimmer“. Nur eine Warnung, der Regelsatz bleibt 3.
  - **`CNT-004` meldet einen eigenen `<link rel="canonical">`** in `<svelte:head>` einer Route oder in `src/app.html`:
    `<SiteHead>` setzt ihn ab 1.0 selbst. Nur eine Warnung, der Regelsatz bleibt 3.
  - `SEC-008` nimmt `PUBLIC_DEALSYSTEM_API` als Pfad (`/_ds/api`) als gleiche Herkunft (`connect-src 'self'`).
- **`QUA-001`, `A11Y-009` und `deploy`** raten nicht mehr „lege Videos im CRM ab“ bzw. „Nutze `<MediaVideo>`“,
  sondern YouTube oder Vimeo mit `<Embed>`. Ein Rahmen ohne `title` verweist auf `<Embed>`. Nur Texte; was die
  Regeln prüfen, ist gleich (Regelsatz unverändert).
- **Neue Warnung `QUA-011`:** Ein Feld vom Typ `file`, `image` oder `gallery` in einer Sammlung, dessen Name oder
  Label nach Video klingt (`video`, `film`), meldet: Dort lässt sich kein Video hochladen; nimm ein `url`-Feld für
  den YouTube- oder Vimeo-Link und `<Embed>`. Bildfelder wie „Vorschaubild zum Video“ und „Profilmappe“ lösen
  nicht aus. Nur eine Warnung, der Regelsatz bleibt 3.

### create-dealsystem-site

- Der Starter verlangt `@dealsystem/site ^1.0.0` und `dealsystem ^1.0.0`. Überall `npm create dealsystem-site@latest`.
- **Git:** Der neue Ordner wird ein Git-Repository mit erstem Commit, wenn Git installiert ist. Ohne Git, in einem
  bestehenden Repository oder ohne `user.name`/`user.email` wird übersprungen, mit Grund in der Ausgabe; die
  Git-Konfiguration bleibt unberührt, das Anlegen scheitert nie daran. Fehlt `_gitignore` in der Vorlage, schreibt
  der Starter eine `.gitignore` mit `node_modules/`, `.svelte-kit/`, `build/`, `.env`, `.env.*` und `.dealsystem/`.
- **Preis als Zahl:** Das Feld `preis` der Beispiel-Sammlung `angebote` hat den Typ `number` („Preis in Euro“);
  `src/lib/preis.ts` zeigt ihn als „320.000 €“. Sonst meldete der Starter selbst `QUA-012`.
- README und Kommentare: „Eigene Website → Inhalte“ statt „CMS“.

## 0.2.8 (22.11.2026)

Nur `@dealsystem/site`. Die CLI `dealsystem` und `create-dealsystem-site` bleiben 0.2.7: Ihr Code ist unverändert,
und beide verlangen `@dealsystem/site ^0.2.7`, nehmen 0.2.8 also von selbst. Der Vertrag entspricht Core e0298731d.

### @dealsystem/site

- **`<Booker>` bleibt bei einer Ablehnung nie stumm:** Lehnt der Server Angaben ab, die der Booker keinem sichtbaren
  Feld zuordnen kann (ein unbekannter Pfad, oder ein Feld, das gerade nicht zu sehen ist, etwa die Zeit),
  erscheint der Fehlerkasten mit Ausweichkontakt, und der Fokus geht darauf. Vorher zeigte der Booker dann gar
  nichts (#26).
- **Ort-Art abgelehnt** (`locationType`, z. B. „Beim Kunden vor Ort“ bei mehreren Plätzen, Core #1039): Fehler an der
  Gruppe „Wie findet der Termin statt?“ (jetzt `radiogroup`), Fokus auf die erste Auswahl (#26).
- **Vertrag** `site-api.v1.json` aus Core b845fb76f (#1048): optionales Feld `canReschedule` an der Termin-Antwort,
  Fehlercode `reschedule_unavailable` (409 beim Verschieben eines Platzes). Der Client ordnet ihn als `rejected` ein,
  nicht als „Zeit vergeben“. Das SDK selbst verschiebt keine Termine (#27).

## 0.2.7 (21.11.2026)

Gilt für `@dealsystem/site`, `create-dealsystem-site` und die CLI `dealsystem` (vorher 0.2.5). Setzt einen Core
voraus, der diese Stände in Production hat: #1021 (Termine vor Ort), #1026 (Testmail für Testläufe), #1032 (T5,
Website-Besuche) und #1034 (Ort-Art in der Anrede der Website). Seit Core 19841bc4b ist das der Fall.

### @dealsystem/site

- **Cookie-Hinweis auf jeder Seite** (#22): Jede Seite mit `<SiteHead />` fragt nach „Marketing“, damit DealSystem
  wiederkehrende Besuche erkennen und einer Anfrage zuordnen kann, auch ohne Tracking-Kennung. Das ändert den
  Hinweis auf allen Seiten; „Cookie-Einstellungen“ steht immer im Fußbereich. „Alle ablehnen“ und „Alle
  akzeptieren“ bleiben gleich gestaltet, nichts ist vorausgewählt.
- **Eigenes Banner** (#22): `consent: { banner: 'own' }` in `dealsystem.config.ts` blendet Hinweis und
  „Cookie-Einstellungen“ aus; das eigene Banner meldet die Wahl mit dem neuen `setConsent()`. Bis dahin gilt nichts
  als erlaubt. Ein Widerruf löscht die Besuchs-ID sofort.
- **Fokus nicht verdeckt** (#22): Solange der Hinweis offen ist, hält die Seite unten seine Höhe frei. Vorher lag der
  Tastaturfokus im Fußbereich unter dem Hinweis (WCAG 2.2, 2.4.11).
- **Anrede aus dem CRM** (#22, #23): Alle Texte der Bausteine für Besucher siezen oder duzen, wie im CRM für die
  Website eingestellt (`site.salutation`, ohne Angabe „Sie“): Cookie-Hinweis, Formular samt Prüf- und
  Fehlermeldungen, Termin-Booker, Fehler der Site-API, Karte, Einbettung, Video, Listen. Einzelne Texte ersetzt die
  Prop `texts` (bzw. die Option `texts` von `createLeadClient()` und `createBookingClient()`). Neue Typen:
  `FormTexts`, `BookerTexts`, `CookieBannerTexts`, `MapEmbedTexts`, `EmbedTexts`, `MediaVideoTexts`,
  `CollectionListTexts`, `RequestTexts`, `Anrede`.
- **Formular:** Ein abgeschaltetes oder unbekanntes Formular meldet „Dieses Formular ist zurzeit nicht verfügbar.“
  statt „Der angefragte Inhalt ist nicht verfügbar.“ (#23).
- **Termin beim Gast und Telefon als Pflicht** (#19): Ort-Art „Bei Ihnen/dir vor Ort“ mit Adressfeldern
  („Wo findet der Termin statt?“), Telefon als Pflicht je Terminart; `addressLabels`, `locationLabels`.
- **Verträge:** `contract/visit-consent.v1.json` neu (Core hält eine byte-gleiche Kopie); `site-api.v1.json` aus
  Core 19841bc4b.

### dealsystem (CLI)

- `dealsystem dev --testmail` oder `DEALSYSTEM_TEST_MAIL=1` (#24): Testläufe schicken die echte Bestätigung als
  „[Test]“-Mail an die Person hinter der Anmeldung; die Konsole nennt Empfänger oder Grund. Ohne den Schalter
  bleibt alles wie bisher.
- Verlangt `@dealsystem/site ^0.2.7`.

### create-dealsystem-site

- Der Starter verlangt `@dealsystem/site ^0.2.7` und `dealsystem ^0.2.7`.
- Kein fester Erfolgstext in Sie mehr auf der Kontaktseite (es gilt der Standard in der Anrede der Website); das
  Feld heißt neutral „Nachricht“ (#23).
