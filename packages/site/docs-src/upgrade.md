# SDK aktualisieren

Ab 1.0 gilt SemVer: Kleine Versionen (1.1, 1.2 …) brechen nichts, eine neue Hauptversion (2.0) kann es. Diese
Seite sagt, was nach einem Sprung auf eine neue Hauptversion von Hand zu tun ist. Ablauf: Skill `aktualisieren`.

## So geht es immer

```bash
npx dealsystem@latest upgrade
```

Der Befehl installiert die neuesten `@dealsystem/site` und `dealsystem` im Projekt, auch über eine Hauptversion
hinweg, und startet danach die neu installierte CLI mit `sync --fix-config` und `check`. Er nennt die Versionen
vorher und nachher. Ohne Anmeldung oder Netz läuft `sync` offline; die Site-API ruft er nicht auf. Danach:

1. die Schritte unten für die neue Hauptversion umsetzen,
2. `npm run check`, `npm run build`, `npx dealsystem check --output build`, bis die Ausgabe mit „Prüfung
   bestanden: Quelltext und fertige Seite geprüft“ endet,
3. hochladen und dem Kunden die Vorschau zeigen; veröffentlichen nur nach seinem Ja (Skill `veroeffentlichen`).

Die Live-Seite ändert sich erst mit dem Veröffentlichen. Bis dahin baut DealSystem Inhaltsänderungen des Kunden
weiter mit dem alten Stand. Hochladen nimmt DealSystem aber nur noch mit SDK 1.x an (`STR-006`).

## Von 0.2.x auf 1.0

Gilt für jedes Projekt, das vor 1.0 angelegt wurde. `upgrade` erledigt Pakete, `svelte.config.js`,
`vite.config.ts`, AGENTS.md-Block und unveränderte Skills. Von Hand:

1. **`privacyHref` entfernen.** `<LeadForm>` und `<Booker>` zeigen über dem Absenden jetzt immer selbst den
   Datenschutz-Hinweis mit Link auf `/datenschutz`. Die Eigenschaft `privacyHref` und die Texte `privacy` und
   `privacyLink` in `texts` gibt es nicht mehr; `npm run check` meldet sie als Typfehler. Löschen. Steht neben
   einem Formular ein eigener Datenschutz-Satz, ebenfalls löschen, sonst steht er doppelt da. Eigene
   Formular-Oberflächen (`createLeadClient`, `createBookingClient`) setzen `<PrivacyNote kind="lead" />` bzw.
   `kind="booking"` über das Absenden (Skill `funnel-mehrstufig`).
2. **Eigenen canonical-Link entfernen.** `<SiteHead>` setzt `<link rel="canonical">` jetzt auf jeder Seite
   (`og:url` setzt `<Seo>`). Einen eigenen in `<svelte:head>` oder `src/app.html` meldet `CNT-004`; löschen.
3. **Auswahlwerte: am einfachsten die Kurzform behalten.** `options: ['Wohnung', 'Haus']` gilt weiter
   unverändert (Wert = Beschriftung); wer sie behält, ändert nichts. Auf `{ value, label }` umstellen nur, wenn
   sich Beschriftungen ändern sollen. Dann:
   - Ist der alte Text schon ein gültiger Wert (Kleinbuchstaben, Ziffern, `_`, `-`, z. B. `'verfuegbar'`), wird
     er der `value`: `{ value: 'verfuegbar', label: 'Sofort verfügbar' }`. Nichts geht verloren.
   - Sonst (`'Wohnung'`, Umlaute, Leerzeichen) entsteht ein neuer Wert (`'wohnung'`). Bestehende Einträge und
     frühere Anfragen behalten den alten Text; die Seite zeigt ihn weiter (`optionLabel()` gibt einen
     unbekannten Wert unverändert zurück). Das CRM nimmt den unveränderten Altwert beim Speichern eines Eintrags
     an und verlangt einen gültigen Wert erst, wenn der Kunde das Feld ändert; dann wählt er neu. Schickt ein
     alter Browser-Tab den alten Text (`'Wohnung'`) an ein Formular, ordnet DealSystem ihn dem `value` mit genau dieser
     Beschriftung zu; die Anfrage geht nicht verloren. Bei Sammlungen sehen Filter und Auswertungen alten und
     neuen Wert weiter getrennt. Sag ihm das vorher in einem Satz.
   - Eigene Formular-Oberflächen aus 0.2.x mit `{#each f.options as option}<option value={option}>` zeigen nach
     dem Umstellen „[object Object]“. Nimm `normalizeOptions(f.options)`: `option.value` als Wert, `option.label`
     als Text (Beispiel im Skill `funnel-mehrstufig`).
4. **Typen der Auswahlwerte.** Werte von `select` und `multiselect` sind jetzt die konkreten Werte aus
   `dealsystem.config.ts` (`'wohnung' | 'haus'`), nicht mehr `string`. `npm run check` meldet deshalb Stellen wie
   `entry.data.art.includes(filter)` mit `filter: string` oder `lead.submit({ art: einText })`. Behandle den Wert
   dort als Text (`String(entry.data.art)`) oder wähle ihn aus den Optionen; angezeigt wird über
   `optionLabel(feld, wert)`. Nach dem Umstellen auf `{ value, label }` können gespeicherte Altwerte außerhalb
   dieser Werte liegen: Ein Nachschlagen wie `farben[entry.data.art]` liefert dann `undefined`; sieh einen
   Ersatz vor.
5. **Slots: `aliases` → `renamedFrom`** an `<Text>`, `<RichText>`, `<Link>` und `<MediaImage key>`. `aliases` wirkt
   weiter, ist aber veraltet. Gleich umbenennen, Werte nicht ändern.
6. **Warnungen `QUA-012` (Zahl als Text):** Bei einer neuen Sammlung gleich `type: 'number'`. Hat die Sammlung
   schon Einträge, erst mit dem Kunden klären; bis dahin bleibt es eine Warnung. DealSystem wandelt gespeicherte
   Texte nicht um: Sie kommen als String („320.000 €“), bis der Kunde im CRM eine Zahl einträgt (Speichern allein
   ändert nichts). Nach dem Umstellen muss die Ausgabe deshalb beides anzeigen können, z. B. mit einer
   `typeof`-Prüfung wie `preisText()` in `src/lib/preis.ts` des Starters (Zahl → „320.000 €“, Text unverändert).
   Sortieren und Filtern nach dem Feld klappt erst, wenn in allen Einträgen eine Zahl steht.
7. **Hinweise von `deploy` lesen.** Dateien direkt im Projektordner gehen nicht mit hoch („nicht hochgeladen“);
   was die Seite braucht, gehört nach `static/` oder `src/`.

## Was mit gespeicherten Daten passiert

- Texte, Bilder, Einträge, Formulare, Anfragen und Termine bleiben, wie sie sind. Das Aktualisieren selbst
  verschiebt und löscht nichts.
- Definitionen aus dem Code (Felder, Sammlungen, Formulare, Buchungen) gelten im CRM erst, wenn die neue Version
  live ist. Ist die Seite schon live, legt eine Vorschau nur neue Schlüssel an.
- Umbenennen: Ein neuer Schlüssel mit `renamedFrom: 'alt'` übernimmt beim Live-Schalten Einstellungen,
  Zuordnungen und Einträge des alten. `renamedFrom` bleibt danach im Code stehen. Rollback zieht zurück. Solange
  ein `renamedFrom` den alten Namen nennt, ist er für ein neues Formular, eine neue Sammlung oder ein neues Feld
  gesperrt (`STR-005`): Sonst wäre unklar, wohin die Daten gehören.
- Fehlt ein Schlüssel mit Daten im CRM ganz, meldet DealSystem nach dem Hochladen oder Veröffentlichen `MAN-001`
  („Hinweise von DealSystem“). Die Daten bleiben gespeichert und wirken wieder, sobald der Schlüssel zurückkommt
  oder ein `renamedFrom` ihn nennt.
- Auswahlwerte: siehe Schritt 3. Ein Wert ändert sich nur, wenn du ihn änderst; `renamedFrom` gibt es für
  Auswahlwerte nicht.
