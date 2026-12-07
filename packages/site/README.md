# @dealsystem/site

Bausteine für Self-Service-Websites auf DealSystem: Svelte-5-Komponenten, Lade-Helfer für den Build, ein
Vite-Plugin und die Konfiguration. Die Seite ist statisch (`@sveltejs/adapter-static`), enthält kein Secret
und spricht das CRM nur über die öffentliche Site-API an.

## Einstiegspunkte

| Import                          | Inhalt                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `@dealsystem/site`              | Komponenten, `consent`, `loadCollection`, `loadEntry`, `optionLabel`, `normalizeOptions`                      |
| `@dealsystem/site/content`      | `getCollection`, `getEntry`, `collectionEntries`, `getSlots`, `getSite`, `sitemap`, `robots` (nur beim Build) |
| `@dealsystem/site/config`       | `defineSite`, `validateSiteConfig`, `handleHttpError`, `siteApiOrigin`, `optionLabel`, `normalizeOptions`     |
| `@dealsystem/site/vite`         | `dealsystem(site)`                                                                                            |
| `@dealsystem/site/project.json` | Was hochgeladen wird: `{ rootFiles, dirs }`. Die CLI liest die Liste aus dem installierten SDK.               |

Ab 1.0 gilt SemVer. Aktualisieren: `npx dealsystem@latest upgrade`; was sich je Hauptversion ändert, steht in
`docs/upgrade.md`.

## Einrichtung

```ts
// dealsystem.config.ts
import { defineSite } from '@dealsystem/site/config';

export default defineSite({
	siteId: '…',
	funnels: {
		kontakt: {
			label: 'Kontakt',
			fields: [
				{ name: 'email', type: 'email', standardField: 'email', required: true },
				// Auswahl: technischer Wert, freie Beschriftung. Gespeichert wird `value`.
				{
					name: 'anliegen',
					type: 'select',
					options: [
						{ value: 'verkauf', label: 'Ich möchte verkaufen' },
						{ value: 'bewertung', label: 'Ich möchte eine Bewertung' },
					],
				},
				{ name: 'nachricht', type: 'textarea' },
			],
		},
	},
});
```

Umbenennen: `renamedFrom` an Formular, Formularfeld, Buchung, Sammlung, Sammlungsfeld und Slot nennt den
früheren Schlüssel (`renamedFrom: 'anfrage'`). Das CRM zieht Einstellungen und Einträge mit, sobald die Version
live ist; `renamedFrom` bleibt danach im Code stehen. Am Slot ersetzt es `aliases` (wirkt weiter, veraltet).

```ts
// vite.config.ts — dealsystem() steht vor sveltekit()
import { sveltekit } from '@sveltejs/kit/vite';
import { dealsystem } from '@dealsystem/site/vite';
import { defineConfig } from 'vite';
import site from './dealsystem.config';

export default defineConfig({ plugins: [dealsystem(site), sveltekit()] });
```

```js
// svelte.config.js
import adapter from '@sveltejs/adapter-static';
import { handleHttpError } from '@dealsystem/site/config';

export default {
	kit: { adapter: adapter({ fallback: '404.html' }), prerender: { handleHttpError } },
};
```

```ts
// src/dealsystem.d.ts — macht funnel- und collection-Schlüssel zu geprüften Typen
import type site from '../dealsystem.config';

declare global {
	interface DealsystemSiteTypes {
		config: typeof site;
	}
}

export {};
```

## Komponenten

| Komponente                                      | Zweck                                                                                                |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `<LeadForm funnel>`                             | Formular mit Beschriftungen, Fehlertexten, Honeypot, Captcha, Versand und festem Datenschutz-Hinweis |
| `<Text key default>`                            | kurzer Text, im CRM änderbar                                                                         |
| `<RichText key default>` / `<RichText content>` | formatierter Text, geprüft                                                                           |
| `<MediaImage src\|media\|key alt>`              | Bild; `alt` ist Pflicht, leer nur mit `decorative`                                                   |
| `<MediaVideo media title>`                      | Video mit Bedienelementen                                                                            |
| `<MapEmbed lat lon title>`                      | Karte von OpenStreetMap, lädt erst nach Zustimmung                                                   |
| `<CollectionList collection entries>`           | Liste von CMS-Einträgen                                                                              |
| `<CookieBanner />`, `<ConsentGate category>`    | Einwilligung, nur wenn nötig; vorher lädt nichts von Dritten                                         |
| `<Tracking />`                                  | Meta Pixel und Google Tag, nur in `<ConsentGate category="marketing">`                               |
| `<Impressum />`, `<Datenschutz />`              | geben den Rechtstext des Kunden aus dem CRM aus; das Paket erzeugt keinen                            |
| `<SiteFooterLegal />`                           | Pflicht-Links und „Cookie-Einstellungen“                                                             |
| `<Seo title description image />`               | Titel, Beschreibung, Vorschaubild je Seite; das CRM kann sie ersetzen                                |
| `<SiteHead favicon />`                          | Favicon, `noindex` und `<link rel="canonical">`, einmal im Layout                                    |

Jede Komponente und Funktion trägt ihre Beschreibung mit Beispiel im Quelltext.

## Gestaltung

Die Komponenten erben Schrift und Textfarbe der Seite. Diese CSS-Variablen ändern den Rest:

| Variable                                       | Standard              | Wirkt auf                |
| ---------------------------------------------- | --------------------- | ------------------------ |
| `--ds-color-primary` / `--ds-color-on-primary` | `#1a1a1a` / `#ffffff` | Schaltflächen            |
| `--ds-color-text` / `--ds-color-surface`       | `#1a1a1a` / `#ffffff` | Formular, Cookie-Hinweis |
| `--ds-color-border`                            | `#6b6b6b`             | Eingabefelder            |
| `--ds-color-error`                             | `#b3261e`             | Fehlertexte              |
| `--ds-color-focus`                             | `#1a56db`             | Fokusrahmen              |
| `--ds-radius`                                  | `4px`                 | Ecken                    |

Die Standardwerte erfüllen die Kontraste von WCAG 2.1 AA. Wer sie ändert, prüft die Kontraste neu.

## Umgebung

| Variable                                                                            | Gesetzt von | Bedeutung                                                                       |
| ----------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------- |
| `DEALSYSTEM_CONTENT_FILE`                                                           | Build-Host  | Pfad des Inhalts-Schnappschusses. Lokal: `.dealsystem/content.json`             |
| `DEALSYSTEM_MANIFEST_FILE`                                                          | Build-Host  | Zielpfad des Manifests. Lokal: `.dealsystem/manifest.json`                      |
| `PUBLIC_DEALSYSTEM_API`, `PUBLIC_DEALSYSTEM_SITE_KEY`, `PUBLIC_DEALSYSTEM_SITE_URL` | Build-Host  | Zugang zur Site-API. Ohne sie antwortet der Dev-Server selbst (Schlüssel `dev`) |

`PUBLIC_DEALSYSTEM_API` ist eine Adresse (Standard `https://app.dealsystem.io`) oder ein Pfad derselben Seite
(`/_ds/api`). Der Client hängt immer `/api/site/v1/…` an; bei einem Pfad liefert `siteApiOrigin()` `self`.
`PUBLIC_DEALSYSTEM_SITE_URL` ist die Hauptadresse der Seite: `<SiteHead>` setzt daraus `<link rel="canonical">`,
`<Seo>` `og:url` (Pfad ohne Abfrage und Anker; nicht auf Fehlerseiten).

## Captcha und Content-Security-Policy

Formulare schützt ALTCHA, ein Proof-of-Work-Verfahren ohne Drittanbieter. Beim ersten Kontakt mit dem
Formular holt der Browser eine Rechenaufgabe von der Site-API (`GET …/captcha`) und löst sie unsichtbar im
Hintergrund; die Lösung geht als `captcha` mit der Anfrage. Dafür ist keine Einwilligung nötig. Das Paket
bringt die Worker für `PBKDF2/SHA-*` und `SHA-*` mit; andere Algorithmen kann die Seite nicht lösen.

Was die CSP der Seite dafür braucht (in einem echten Browser geprüft):

| Direktive     | Wert                                         | Wofür                                                                                      |
| ------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `worker-src`  | `'self'`                                     | Worker des Captchas, eigene Dateien der Seite, kein `blob:`                                |
| `connect-src` | `'self'` und `siteApiOrigin()`               | Aufgabe holen, Formular senden; die Adresse der Site-API kommt aus `PUBLIC_DEALSYSTEM_API` |
| `frame-src`   | `'self'` und `https://www.openstreetmap.org` | Karte über `<MapEmbed />`, nur nach Zustimmung                                             |
| `style-src`   | `'self' 'unsafe-inline'`                     | Stil-Attribute von SvelteKit und vom Captcha-Widget                                        |

`<Tracking />` braucht zusätzlich die Adressen von Google Tag und Meta Pixel in `script-src`, `connect-src`
und `img-src`.

## Marker im fertigen HTML

Für Prüfungen an der Ausgabe setzen die Komponenten feste Attribute: `data-ds-cookie-banner`,
`data-ds-footer-legal`, `data-ds-impressum`, `data-ds-datenschutz`, `data-ds-lead-form="<funnel>"`,
`data-ds-image` (am `<img>`), `data-ds-video`, `data-ds-richtext`, `data-ds-collection="<key>"`, `data-ds-slot="<key>"`,
`data-ds-privacy-note` (Datenschutz-Hinweis über dem Absenden in `<LeadForm>` und `<Booker>`, nicht abschaltbar).

## Anleitungen für Agenten

`docs/` enthält die Anleitungen, die ein KI-Agent im Kundenprojekt liest (`agents-block.md`, Detailseiten,
`llms.txt`). Sie werden mit `npm run docs` im Repo-Root aus dem Code und aus `docs-src/` erzeugt und nie von
Hand geändert.

## Vertrag

`contract/site-api.v1.json` ist die Kopie des Vertrags aus dem Core, gegen die der Client getestet ist
(siehe `contract/README.md`).
