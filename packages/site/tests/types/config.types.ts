// Typ-Tests: diese Datei wird nur geprüft, nie ausgeführt. Jedes
// `@ts-expect-error` muss einen echten Fehler treffen, sonst schlägt `check` fehl.
import { defineSite } from '../../src/lib/config/index.js';
import { getCollection, getEntry } from '../../src/lib/content/index.js';
import { loadCollection, optionLabel } from '../../src/lib/index.js';
import type {
	CollectionKey,
	FunnelKey,
	LeadValues,
	MediaRef,
	SafeHtml,
	SlotKey,
} from '../../src/lib/index.js';
import site from './dealsystem.config.js';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const assert = <T extends true>(): T | void => undefined;

// Schlüssel kommen aus dealsystem.config.ts.
assert<Equal<FunnelKey, 'kontakt'>>();
assert<Equal<CollectionKey, 'angebote'>>();

// Einträge sind nach den Feldern der Sammlung typisiert.
const angebote = await getCollection('angebote');
const erstes = angebote[0]!;
assert<Equal<typeof erstes.data.titel, string>>();
assert<Equal<typeof erstes.data.preis, number | null>>();
assert<Equal<typeof erstes.data.beschreibung, SafeHtml | null>>();
// Eine gewöhnliche Zeichenkette ist kein bereinigtes HTML.
// @ts-expect-error string ist kein SafeHtml
const roh: SafeHtml = '<b>x</b>';
void roh;
// Ohne `slotKeys` in src/dealsystem.d.ts ist jeder Schlüssel erlaubt.
assert<Equal<SlotKey, string>>();
assert<Equal<typeof erstes.media.bilder, MediaRef[]>>();
// Auswahlfelder liefern den gespeicherten Wert (`value`), nie die Beschriftung.
assert<Equal<typeof erstes.data.status, 'frei' | 'reserviert'>>();
assert<Equal<typeof erstes.data.merkmale, ('Balkon' | 'garten')[] | null>>();
// Für die Anzeige: optionLabel mit dem Feld aus der Konfiguration.
const statusFeld = site.collections.angebote.fields.find((f) => f.name === 'status');
const statusText: string = optionLabel(statusFeld, erstes.data.status);
void statusText;
// Werte eines Formulars: Auswahl als Wert-Union.
type Kontakt = LeadValues<'kontakt'>;
assert<Equal<Kontakt['art'], 'kauf' | 'Miete' | undefined>>();
assert<Equal<Kontakt['themen'], readonly ('Haus' | 'Wohnung')[] | undefined>>();
const kontakt: Kontakt = { email: 'a@b.de', art: 'kauf' };
void kontakt;
// @ts-expect-error die Beschriftung ist kein gespeicherter Wert
const falsch: Kontakt = { art: 'Kauf' };
void falsch;
// @ts-expect-error Bilder stehen unter media, nicht unter data
void erstes.data.bilder;
// @ts-expect-error unbekanntes Feld
void erstes.data.title;

// @ts-expect-error Tippfehler im Schlüssel der Sammlung
await getCollection('angebot');
// @ts-expect-error Tippfehler im Schlüssel der Sammlung
await getEntry('angebte', 'x');
// @ts-expect-error Tippfehler im Schlüssel der Sammlung
await loadCollection('blog');

// Ergebnisse der Site-API sind eine Unterscheidung, kein Throw.
const loaded = await loadCollection('angebote');
if (loaded.ok) void loaded.data.entries[0]?.data.titel;
else void loaded.error.kind;
// @ts-expect-error ohne Prüfung von ok gibt es keine Daten
void loaded.data;

// defineSite prüft Feldtypen und Standardfelder.
defineSite({
	siteId: 's',
	// @ts-expect-error unbekannter Feldtyp
	funnels: { kontakt: { label: 'K', fields: [{ name: 'email', type: 'mail' }] } },
});
defineSite({
	siteId: 's',
	// @ts-expect-error unbekanntes Standardfeld
	funnels: { kontakt: { label: 'K', fields: [{ name: 'n', type: 'text', standardField: 'name' }] } },
});
// @ts-expect-error siteId fehlt
defineSite({ funnels: {} });
defineSite({
	siteId: 's',
	// @ts-expect-error Quelle "object" gibt es noch nicht
	collections: { a: { source: 'object', label: 'A', route: '/a/:slug', fields: [] } },
});
