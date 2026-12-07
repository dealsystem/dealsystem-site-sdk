// Regelkatalog von `dealsystem check` (Konzept Abschnitt 7, „Regeln von dealsystem check“).
// Neue Regeln kommen zuerst als Warnung und werden frühestens mit der nächsten Minor-Version zum Fehler.
// `RULE_SET_VERSION` steigt, sobald sich das Urteil ändern kann: eine neue oder geänderte Fehler-Regel, ein
// geänderter Schweregrad. Der Core gibt die Version dem Build-Host vor (`SELF_SITE_RULE_SET_VERSION`); weicht sie
// ab, scheitert jeder Build. Eine neue Warnung lässt das Urteil gleich und erhöht die Version deshalb nicht (CNT-003).
// Inhalts-Rebuilds prüfen nachsichtig (`runCheck({ lenient: true })`): Fehler werden Warnungen, außer bei harten
// Regeln (`hard`, Vertrag ab SDK 1.0, Abschnitt 4 „Regeln“). So baut Code, der einmal angenommen wurde, mit neuen
// Inhalten weiter, auch wenn der Katalog inzwischen strenger ist.

import type { RuleMeta } from './types.js';

// 3: fremde Dienste über `external` und `dealsystemCsp()` (Phase 2, Paket A). Verschärfungen gelten als Fehler nur
// für Seiten mit `dealsystemCsp()`; Seiten mit der festen CSP bis SDK 0.1 bekommen sie als Warnung.
export const RULE_SET_VERSION = '3';

/**
 * Bereich von `@dealsystem/site` für `npx dealsystem check` auf dem Rechner des Kunden. Der Build-Host gibt immer
 * seinen eigenen mit (`sdkRange` aus dem Job: Uploads `>=1.0.0 <2.0.0`, Inhalts-Rebuilds `>=0.2.0 <2.0.0`); dann
 * gilt dieser Wert nicht.
 */
export const DEFAULT_SDK_RANGE = '>=1.0.0 <2.0.0';

/**
 * Harte Regeln: bleiben auch bei `lenient: true` Fehler. Alle `SEC-*` (Sicherheit, auch SEC-011, das an der Domain
 * hängt und sich gerade im Inhalts-Rebuild ändert) und alle `BLD-*` (Build-Host), dazu die Grenzen der Ausgabe und
 * die Grundform des Projekts, und `STR-006` (SDK-Bereich): Sonst prüfte niemand, ob ein Inhalts-Rebuild ein SDK
 * im Bereich des Core hat. Die einzige Stelle, die das festlegt; `RULES[].hard` folgt daraus.
 */
const HARD_RULE_PREFIXES: readonly string[] = ['SEC-', 'BLD-'];
const HARD_RULE_IDS: ReadonlySet<string> = new Set(['QUA-001', 'STR-001', 'STR-002', 'STR-006']);

export function isHardRule(id: string): boolean {
	return HARD_RULE_IDS.has(id) || HARD_RULE_PREFIXES.some((prefix) => id.startsWith(prefix));
}

const RULE_DEFS: readonly Omit<RuleMeta, 'hard'>[] = [
	// ------------------------------------------------------------------ Struktur
	{
		id: 'STR-001',
		severity: 'error',
		stages: ['source'],
		title: '`@sveltejs/adapter-static` in svelte.config.js',
		fix: 'Setze in svelte.config.js den Adapter `@sveltejs/adapter-static`: `import adapter from "@sveltejs/adapter-static"` und `kit: { adapter: adapter() }`.',
	},
	{
		id: 'STR-002',
		severity: 'error',
		stages: ['source'],
		title:
			'kein Server-Code: keine `+server.ts` (außer sitemap.xml/robots.txt), keine `hooks.server.ts`, keine Form-Actions',
		fix: 'Lösche die Datei. Formulare gehen über `<LeadForm>`, Daten über `getCollection()`.',
	},
	{
		id: 'STR-003',
		severity: 'error',
		stages: ['source'],
		title: '`+page.server.ts`/`+layout.server.ts` nur mit `prerender = true`; Lade-Helfer nur dort',
		fix: 'Ergänze `export const prerender = true` in der Datei oder in `src/routes/+layout.ts`.',
	},
	{
		id: 'STR-004',
		severity: 'error',
		stages: ['source'],
		title: 'dynamische Routen exportieren `entries()`',
		fix: "Exportiere in `+page.server.ts` der Route `export const entries = () => collectionEntries('<key>')`.",
	},
	{
		id: 'STR-005',
		severity: 'error',
		stages: ['source'],
		title: '`dealsystem.config.ts` gültig, `siteId` gesetzt',
		fix: 'Führe `npx dealsystem init` aus.',
	},
	{
		id: 'STR-008',
		severity: 'error',
		stages: ['source'],
		title:
			"`kit.prerender` in svelte.config.js: `handleHttpError` aus `@dealsystem/site/config` und `handleUnseenRoutes: 'ignore'`",
		fix: "Ergänze in svelte.config.js `import { handleHttpError } from '@dealsystem/site/config'` und `kit: { prerender: { handleHttpError, handleUnseenRoutes: 'ignore' } }`, oder führe `npx dealsystem sync --fix-config` aus.",
	},
	{
		id: 'STR-009',
		severity: 'error',
		stages: ['source'],
		title: 'Vite-Plugin `dealsystem(site)` vor `sveltekit()` in vite.config.ts',
		fix: "Schreibe in vite.config.ts `plugins: [dealsystem(site), sveltekit()]` mit `import { dealsystem } from '@dealsystem/site/vite'` und `import site from './dealsystem.config.ts'`.",
	},
	{
		id: 'STR-006',
		severity: 'error',
		stages: ['source'],
		title: '`@dealsystem/site` im unterstützten Versionsbereich',
		fix: 'Aktualisiere mit `npx dealsystem@latest upgrade`: Der Befehl installiert die neuesten Pakete und prüft das Projekt danach.',
	},
	{
		id: 'STR-007',
		severity: 'error',
		stages: ['source'],
		title: '`package-lock.json` vorhanden und passend zu package.json',
		fix: 'Führe `npm install` aus und lade das Lockfile mit hoch.',
	},
	// ------------------------------------------------------------- Abhängigkeiten
	{
		id: 'DEP-001',
		severity: 'error',
		stages: ['source'],
		title: 'direkte Abhängigkeiten stehen auf der Positiv-Liste',
		fix: 'Entferne das Paket mit `npm uninstall <name>`. Freigegebene Pakete: `npx dealsystem check --allowed`.',
	},
	{
		id: 'DEP-002',
		severity: 'error',
		stages: ['source'],
		title: 'Pakete kommen nur aus der npm-Registry (kein Git, keine URL, kein `file:`)',
		fix: 'Installiere die veröffentlichte Version aus der npm-Registry: `npm install <name>@latest`.',
	},
	// -------------------------------------------------------------- Sicherheit
	{
		id: 'SEC-001',
		severity: 'error',
		stages: ['source', 'output'],
		title: 'kein Zugangsschlüssel in Quelle oder Ausgabe',
		fix: 'Entferne den Schlüssel und erneuere ihn beim Anbieter. Diese Seite braucht keine Secrets.',
	},
	{
		id: 'SEC-002',
		severity: 'error',
		stages: ['source'],
		title: 'kein `$env/static/private`, `$env/dynamic/private`, keine `.env` im Upload',
		fix: 'Private Umgebungsvariablen gibt es auf einer statischen Seite nicht. Entferne den Import.',
	},
	{
		id: 'SEC-003',
		severity: 'error',
		stages: ['source'],
		title: 'kein `{@html}` außerhalb der SDK-Komponenten',
		fix: 'Ersetze `{@html …}` durch `<RichText>` oder gib den Text normal aus.',
	},
	{
		id: 'SEC-004',
		severity: 'error',
		stages: ['source'],
		title: 'kein eigener Aufruf von `/api/site/`, `/api/v1/`, `/api/internal/`',
		fix: 'Sprich die DealSystem-API nicht direkt an. Nutze `<LeadForm>`, `getCollection()` oder `<CollectionList>`.',
	},
	{
		id: 'SEC-005',
		severity: 'error',
		stages: ['source'],
		title:
			'`kit.csp: dealsystemCsp()` (oder die feste Liste bis SDK 0.1); `external` in dealsystem.config.ts gültig: nur `https://host`, Platzhalter nicht in `script`/`frame`, kein `unsafe-eval`',
		fix: 'Schreibe in svelte.config.js `csp: dealsystemCsp()` (`npx dealsystem sync --fix-config`) und trage fremde Hosts unter `external` in dealsystem.config.ts ein (extern.md).',
	},
	{
		id: 'SEC-006',
		severity: 'error',
		stages: ['source'],
		title:
			'kein `eval`, `new Function`, WebAssembly, kein Inline-Event-Handler als Zeichenkette, kein `<script>` ohne `src`, kein eigener Inhaltsblock `ds-content`',
		fix: 'Entferne den Fund; die Seite läuft mit einer strengen Content-Security-Policy. Eigenen Code legst du als Datei in `static/scripts/` ab und lädst ihn mit `<ExternalScript>` (extern.md).',
	},
	{
		id: 'SEC-007',
		severity: 'error',
		stages: ['source'],
		title:
			'eigenes `<form>` mit `onsubmit`, ohne `action` oder nur auf dieselbe Seite/`#`; kein `method="post"` mit `action`, kein fremdes `target`',
		fix: 'Lass `action` weg, schreib `<form onsubmit={senden}>` und sende in `senden` mit `createLeadClient()`; oder nimm `<LeadForm funnel="…" />` mit dem Formular unter `funnels` in dealsystem.config.ts.',
	},
	{
		id: 'SEC-008',
		severity: 'error',
		stages: ['source', 'output'],
		title:
			'fremde Rahmen und Skripte nur über `<Embed>`/`<ExternalScript>` mit Eintrag unter `external`; CSP der fertigen Seite = erwartete CSP',
		fix: 'Trage den Dienst unter `external` in dealsystem.config.ts ein und binde ihn mit `<Embed>` (Video, Karte, Termin) oder `<ExternalScript>` (Skript) ein. Anleitung: extern.md. Lockere nicht die Regeln in svelte.config.js.',
	},
	{
		id: 'SEC-009',
		severity: 'error',
		stages: ['source', 'output'],
		title: 'kein Passwortfeld (`<input type="password">`)',
		fix: 'Entferne das Passwortfeld. Eine Seite auf DealSystem hat keine Anmeldung.',
	},
	{
		id: 'SEC-010',
		severity: 'error',
		stages: [],
		title:
			'deklarierte fremde Hosts sind nicht als gefährlich gemeldet (Prüfung durch DealSystem beim Hochladen)',
		fix: 'Entferne den Dienst aus `external` in dealsystem.config.ts und aus der Seite. Ein gemeldeter Host schadet den Besuchern.',
	},
	{
		id: 'SEC-011',
		severity: 'error',
		stages: ['output'],
		title:
			'`<ExternalScript>` nur auf Seiten mit eigener Domain, solange `dealsystem.site` nicht auf der Public Suffix List steht (nur Build-Host)',
		fix: 'Verbinde eine eigene Domain (Eigene Website → Domains) oder nimm `<ExternalScript>` heraus. Videos über `<Embed>` und `<Tracking />` gehen auch ohne.',
	},
	// --------------------------------------------------------------- Datenschutz
	{
		id: 'PRV-001',
		severity: 'error',
		stages: ['source', 'output'],
		title:
			'keine externen Skripte, Styles, Iframes, Schriften, Bilder vor der Einwilligung (außerhalb `<Embed>`, `<ExternalScript>`, `<ConsentGate>`)',
		fix: 'Lege die Datei lokal ab (Ordner `static/` oder Import). Fremde Dienste bindest du mit `<Embed>` oder `<ExternalScript>` ein (extern.md).',
	},
	{
		id: 'PRV-002',
		severity: 'error',
		stages: ['source', 'output'],
		title: 'keine Google-Fonts- oder CDN-Schrift-URLs',
		fix: 'Schriften müssen lokal liegen. Installiere `@fontsource/<name>` und importiere sie in `src/routes/+layout.svelte`.',
	},
	{
		id: 'PRV-003',
		severity: 'error',
		stages: ['source'],
		title:
			'Tracking über `<Tracking>` oder als Datei in `static/`, geladen von `<ExternalScript>` mit Kategorie `statistics`/`marketing`',
		fix: 'Google Tag und Meta Pixel: Kennung im CRM eintragen und `<ConsentGate category="marketing"><Tracking /></ConsentGate>`. Andere Snippets als Datei unter `static/scripts/` mit `<ExternalScript>` laden (extern.md).',
	},
	{
		id: 'PRV-004',
		severity: 'error',
		stages: ['source', 'output'],
		title: 'Routen `/impressum` und `/datenschutz` mit `<Impressum>` bzw. `<Datenschutz>`',
		fix: 'Lege `src/routes/impressum/+page.svelte` mit `<Impressum />` und `src/routes/datenschutz/+page.svelte` mit `<Datenschutz />` an.',
	},
	{
		id: 'PRV-005',
		severity: 'error',
		stages: ['source', 'output'],
		title: 'jede Seite verlinkt Impressum und Datenschutz und enthält den Cookie-Hinweis',
		fix: 'Füge `<SiteFooterLegal />` und `<CookieBanner />` in `src/routes/+layout.svelte` ein.',
	},
	{
		id: 'PRV-006',
		severity: 'warning',
		stages: ['source'],
		title: 'kein eigener Zugriff auf `document.cookie`, `localStorage`, `sessionStorage`',
		fix: 'Wenn das Speichern nicht technisch nötig ist, gehört es hinter `<ConsentGate>`.',
	},
	{
		id: 'PRV-008',
		severity: 'warning',
		stages: ['source'],
		title: 'eigener fremder Dienst unter `external` nennt `provider`, `purpose` und `privacyUrl`',
		fix: 'Ergänze Anbieter mit Sitz, Zweck und Datenschutz-Link: Der Cookie-Hinweis zeigt sie dem Besucher.',
	},
	// ------------------------------------------------------------ Barrierefreiheit
	{
		id: 'A11Y-001',
		severity: 'error',
		stages: ['source', 'output'],
		title: '`<html lang>` gesetzt',
		fix: 'Setze `<html lang="de">` in `src/app.html`.',
	},
	{
		id: 'A11Y-002',
		severity: 'error',
		stages: ['source', 'output'],
		title: 'jedes Bild hat `alt`; `<img>` nur über `<MediaImage>`',
		fix: 'Ersetze `<img>` durch `<MediaImage>` und beschreibe das Bild in `alt`. Rein dekorativ: `alt="" decorative`.',
	},
	{
		id: 'A11Y-003',
		severity: 'error',
		stages: ['output'],
		title: 'genau eine `<h1>` je Seite, keine übersprungene Überschriften-Ebene',
		fix: 'Nutze genau eine `<h1>` je Seite und danach jeweils die nächste Ebene.',
	},
	{
		id: 'A11Y-004',
		severity: 'error',
		stages: ['output'],
		title: 'Formularfelder haben eine verknüpfte Beschriftung',
		fix: 'Nutze `<LeadForm>` oder ergänze `<label for="…">`.',
	},
	{
		id: 'A11Y-005',
		severity: 'error',
		stages: ['output'],
		title: 'Links und Schaltflächen haben einen zugänglichen Namen; kein „hier klicken“ als einziger Text',
		fix: 'Ergänze sichtbaren, beschreibenden Text oder `aria-label`.',
	},
	{
		id: 'A11Y-006',
		severity: 'error',
		stages: ['source'],
		title: 'Farbpaare der Design-Tokens erreichen 4,5:1',
		fix: 'Wähle für `--color-on-<name>` oder `--color-<name>` einen Farbton mit mindestens 4,5:1 Kontrast.',
	},
	{
		id: 'A11Y-007',
		severity: 'error',
		stages: ['source'],
		title: 'kein `outline: none` ohne Ersatz, kein `tabindex` > 0, kein `user-scalable=no`',
		fix: 'Entferne den Fund; Tastaturnutzer brauchen den sichtbaren Fokus.',
	},
	{
		id: 'A11Y-008',
		severity: 'error',
		stages: ['output'],
		title: '`<title>` und `meta description` je Seite, Titel eindeutig',
		fix: 'Ergänze `<svelte:head><title>…</title><meta name="description" content="…" /></svelte:head>`.',
	},
	{
		id: 'A11Y-009',
		severity: 'error',
		stages: ['source', 'output'],
		title: 'Videos über `<Embed>` oder `<MediaVideo>` mit `title`; kein Autoplay mit Ton',
		fix: 'Ein Video des Kunden kommt zu YouTube oder Vimeo und auf die Seite mit `<Embed id="video" src="…" title="…" />` (Vorlage `youtube` oder `vimeo` unter `external`, Anleitung: extern.md). Ins CRM lässt sich kein Video hochladen.',
	},
	// ----------------------------------------------------------------- Qualität
	{
		id: 'QUA-001',
		severity: 'error',
		stages: ['output'],
		title: 'Ausgabe ≤ 200 MB, ≤ 10 000 Dateien, Einzeldatei ≤ 25 MB',
		fix: 'Verkleinere Bilder. Videos gehören nicht ins Projekt: Der Kunde lädt sie bei YouTube oder Vimeo hoch, du bindest den Link mit `<Embed>` ein (Anleitung: extern.md). Ins CRM lässt sich kein Video hochladen.',
	},
	{
		id: 'QUA-002',
		severity: 'warning',
		stages: ['output'],
		title: 'JavaScript je Seite ≤ 300 KB (gzip)',
		fix: 'Entferne ungenutzte Pakete und große Bibliotheken.',
	},
	{
		id: 'QUA-003',
		severity: 'error',
		stages: ['output'],
		title: 'keine toten internen Links, `404.html` vorhanden',
		fix: 'Korrigiere den Link oder lege die Zielseite an.',
	},
	{
		id: 'QUA-004',
		severity: 'error',
		stages: ['output'],
		title: '`sitemap.xml` und `robots.txt` vorhanden',
		fix: 'Stelle `src/routes/sitemap.xml/+server.ts` und `src/routes/robots.txt/+server.ts` aus dem Starter wieder her (mit `export const prerender = true`).',
	},
	{
		id: 'QUA-005',
		severity: 'error',
		stages: ['source'],
		title: 'jedes Formular hat ein Feld mit `standardField` `email` oder `phone`',
		fix: "Ergänze im Formular ein Feld `{ name: 'email', type: 'email', standardField: 'email', required: true }`.",
	},
	{
		id: 'QUA-006',
		severity: 'error',
		stages: ['source'],
		title: 'Schlüssel-Formate (Slots, Formulare, Sammlungen), kein Slot-Schlüssel mit zwei Typen',
		fix: 'Formular- und Sammlungs-Schlüssel: Kleinbuchstaben, Ziffern und Bindestriche, z. B. `kontakt`. Slot-Schlüssel: zwei bis fünf Teile mit Punkten, der erste ohne Bindestrich, z. B. `ueberuns.team.titel` für die Seite „Über uns“.',
	},
	{
		id: 'QUA-007',
		severity: 'warning',
		stages: ['source'],
		title: 'AGENTS.md-Block passt zur installierten SDK-Version',
		fix: 'Führe `npx dealsystem sync` aus, damit die Agenten-Anleitung zur SDK-Version passt.',
	},
	{
		id: 'QUA-009',
		severity: 'warning',
		stages: ['source'],
		title: '`<Zeitfenster>`: `ab`/`bis` als feste Zeitpunkte mit Zeitzone, `ab` vor `bis`',
		fix: 'Schreibe den Zeitpunkt als feste Zeichenkette mit Zeitzone, z. B. `bis="2026-12-01T18:00:00+01:00"` (Winterzeit, Sommerzeit `+02:00`). Keine Variable, sonst kann DealSystem zur Grenze nicht neu bauen.',
	},
	{
		id: 'QUA-008',
		severity: 'warning',
		stages: ['source'],
		title:
			'eigene Oberfläche mit `createLeadClient`: Ausweichkontakt (`fallback`) und Bot-Falle (`<LeadHoneypot>`)',
		fix: 'Zeig bei jedem Fehler außer `validation` `result.message` und den Ausweichkontakt `result.fallback` (Telefon, E-Mail) und setz `<LeadHoneypot client={lead} />` in die Oberfläche. Vorlage: Skill `funnel-mehrstufig`.',
	},
	{
		id: 'QUA-010',
		severity: 'warning',
		stages: ['source'],
		title: 'höchstens 50 Felder je Formular (mehr übernimmt das CRM nicht)',
		fix: 'Teile das Formular auf oder streiche Felder. Felder ab dem 51. kommen nur als Notiz an, ohne Prüfung und ohne Zuordnung im CRM. Versteckte Felder zählen mit.',
	},
	{
		id: 'QUA-011',
		severity: 'warning',
		stages: ['source'],
		title: 'kein Datei- oder Bildfeld für Videos in Sammlungen (ins CRM lässt sich kein Video hochladen)',
		fix: "Mach daraus ein Feld vom Typ `url` für den YouTube- oder Vimeo-Link, z. B. `{ name: 'video', type: 'url', label: 'YouTube-Link' }`, und gib es mit `<Embed>` aus. Anleitung: extern.md.",
	},
	{
		id: 'QUA-012',
		severity: 'warning',
		stages: ['source'],
		title: 'Zahlen in Sammlungen (Preis, Zimmer, Fläche, Baujahr …) als `number`, nicht als `text`',
		fix: "Nutze `type: 'number'`, sonst lässt sich nicht danach sortieren oder filtern, z. B. `{ name: 'preis', type: 'number', label: 'Preis in Euro' }`. Einheit und Tausenderpunkte gehören in die Ausgabe, nicht in den Wert.",
	},
	// ------------------------------------------------------------------ Inhalte
	{
		id: 'CNT-001',
		severity: 'warning',
		stages: ['source'],
		title: 'Überschriften und längere Texte als Content-Slot statt fest im Code',
		fix: 'Lege den Text als Slot an, damit er im CRM änderbar ist: `<Text key="seite.bereich.name" default="…" />` (Überschrift: `as="h2"`, mehrzeilig: `multiline`, mit Formatierung: `<RichText>`).',
	},
	{
		id: 'CNT-002',
		severity: 'warning',
		stages: ['source'],
		title: 'Adresse, Telefonnummer und E-Mail-Adresse kommen aus dem CRM, nicht aus dem Code',
		fix: 'Nimm die Angabe aus dem CRM: `getSite()` aus `@dealsystem/site/content` liefert `company`, `address`, `email` und `phone` (im Starter als `data.site` auf jeder Seite). Gib sie mit `{data.site.address}` aus. Ändert der Kunde sie im CRM, folgt die Seite.',
	},
	{
		id: 'CNT-003',
		severity: 'warning',
		stages: ['source'],
		title: 'kein `\\n` im `default` von `<Text>`/`<RichText>`: im Attribut ist es kein Zeilenumbruch',
		fix: "Setz den Text in geschweifte Klammern, dann ist `\\n` ein echter Zeilenumbruch: `default={'1. Erster Schritt\\n2. Zweiter Schritt'}`. Leerzeile (`\\n\\n`) = neuer Absatz. Bei `<Text>` zusätzlich `multiline`. Beispiele: komponenten.md, `<Text>` und `<RichText>`.",
	},
	{
		id: 'CNT-004',
		severity: 'warning',
		stages: ['source'],
		title:
			'Titel und Beschreibung über `<Seo>`, Favicon, `noindex` und canonical über `<SiteHead>`, damit „Google und Teilen“ im CRM wirkt',
		fix: 'Ersetze `<title>` und `<meta name="description">` in `<svelte:head>` durch `<Seo title="…" description="…" />` (Import aus `@dealsystem/site`). Ins Haupt-Layout gehört `<SiteHead favicon="/favicon.svg" />`, der Favicon-Link nicht nach `src/app.html`. Einen eigenen `<link rel="canonical">` entfernst du; `<SiteHead>` setzt ihn.',
	},
	// ------------------------------------------------- Meldungen des Build-Hosts
	{
		id: 'BLD-001',
		severity: 'error',
		stages: [],
		title: '`npm ci` oder `vite build` scheitert',
		fix: 'Führe lokal `npm run build` aus und behebe den ersten Fehler.',
	},
	{
		id: 'BLD-002',
		severity: 'error',
		stages: [],
		title: 'Zeit- oder Speichergrenze des Builds überschritten',
		fix: 'Der Build darf höchstens 5 Minuten und 2 GB brauchen. Entferne große Abhängigkeiten oder Seiten mit sehr vielen Einträgen.',
	},
	{
		id: 'BLD-003',
		severity: 'error',
		stages: [],
		title: 'Archiv oder Ausgabe ungültig (Symlinks, `..` im Pfad, Gerätedateien, Größengrenze)',
		fix: 'Entferne Symlinks und Dateien außerhalb des Projekts und verkleinere große Dateien. Lade nur mit `npx dealsystem deploy` hoch; es packt ausschließlich die erlaubten Dateien.',
	},
];

/** Der Katalog; `hard` aus `isHardRule`. */
export const RULES: readonly (RuleMeta & { hard: boolean })[] = RULE_DEFS.map((rule) => ({
	...rule,
	hard: isHardRule(rule.id),
}));

const BY_ID = new Map(RULES.map((r) => [r.id, r]));

export function getRule(id: string): RuleMeta | undefined {
	return BY_ID.get(id);
}
