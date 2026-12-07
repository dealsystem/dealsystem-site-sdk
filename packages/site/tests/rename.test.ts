import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateSiteConfig } from '../src/lib/config/index.js';
import { readSiteConfig } from '../src/lib/config/static/index.js';
import { collectionEntries, CONTENT_FILE_ENV, getCollection, getEntry } from '../src/lib/content/index.js';
import { setSiteDataForTests } from '../src/lib/internal/siteData.js';
import { collectionEntriesOf, funnelActive, renamedFromList } from '../src/lib/rename.js';
import { normalizeSnapshot } from '../src/lib/snapshot.js';
import type { SiteConfig } from '../src/lib/types.js';
import { buildManifest, buildSiteData } from '../src/lib/vite/index.js';
import { scanSlots, SlotScanError } from '../src/lib/vite/scan.js';
import { testSiteData } from './helpers.js';

const email = { name: 'email', type: 'email', standardField: 'email', required: true } as const;
const funnel = (extra: object = {}) => ({ label: 'Kontakt', fields: [email], ...extra });

describe('renamedFrom in dealsystem.config.ts', () => {
	it('nimmt einen Namen oder eine Liste an Formular, Feld, Sammlung, Sammlungsfeld und Buchung', () => {
		expect(
			validateSiteConfig({
				siteId: 's1',
				funnels: {
					anfrage: funnel({ renamedFrom: 'kontakt' }),
					rueckruf: {
						label: 'Rückruf',
						renamedFrom: ['telefon', 'anruf'],
						fields: [{ ...email, renamedFrom: 'mail' }],
					},
				},
				collections: {
					objekte: {
						label: 'Objekte',
						route: '/objekte/:slug',
						renamedFrom: 'angebote',
						fields: [{ name: 'titel', type: 'text', renamedFrom: ['name', 'ueberschrift'] }],
					},
				},
				booking: { beratung: { label: 'Beratung', renamedFrom: 'erstgespraech' } },
			}),
		).toEqual([]);
	});

	it('Format wie die Schlüssel selbst, je Art', () => {
		const problems = validateSiteConfig({
			siteId: 's1',
			funnels: { anfrage: funnel({ renamedFrom: 'Kontakt Form' }) },
			collections: {
				objekte: {
					label: 'Objekte',
					route: '/objekte/:slug',
					renamedFrom: ['angebote', 'alte_angebote'],
					fields: [{ name: 'titel', type: 'text', renamedFrom: '1name' }],
				},
			},
			booking: { beratung: { renamedFrom: 'x'.repeat(51) } },
		});
		expect(problems.map((p) => p.path)).toEqual([
			'funnels.anfrage.renamedFrom',
			'collections.objekte.fields[0].renamedFrom',
			'collections.objekte.renamedFrom',
			'booking.beratung.renamedFrom',
		]);
		expect(problems[2]!.message).toContain('"alte_angebote"');
		// Kein Schlüssel-Fehler (QUA-006), sondern Konfiguration (STR-005): eigene Meldung.
		for (const p of problems) expect(p.message).not.toMatch(/-Schlüssel ".*" ist ungültig/);
	});

	it('kein Verweis auf sich selbst, kein Name, den es noch gibt, kein alter Name für zwei', () => {
		const problems = validateSiteConfig({
			siteId: 's1',
			funnels: {
				kontakt: funnel({ renamedFrom: 'kontakt' }),
				anfrage: funnel({ renamedFrom: ['rueckruf', 'alt'] }),
				rueckruf: funnel({ renamedFrom: 'alt' }),
			},
		});
		expect(problems).toEqual([
			{ path: 'funnels.kontakt.renamedFrom', message: expect.stringContaining('eigene Name') },
			{ path: 'funnels.anfrage.renamedFrom', message: expect.stringContaining('gibt es noch') },
			{ path: 'funnels.rueckruf.renamedFrom', message: expect.stringContaining('steht schon bei "anfrage"') },
		]);
		expect(
			validateSiteConfig({
				siteId: 's1',
				funnels: {
					kontakt: {
						label: 'K',
						fields: [email, { name: 'nachricht', type: 'textarea', renamedFrom: 'email' }],
					},
				},
			}),
		).toEqual([
			{ path: 'funnels.kontakt.fields[1].renamedFrom', message: expect.stringContaining('gibt es noch') },
		]);
	});

	it('meldet Zahlen und Objekte statt Namen', () => {
		expect(
			validateSiteConfig({ siteId: 's1', funnels: { anfrage: funnel({ renamedFrom: [1] }) } }).map(
				(p) => p.path,
			),
		).toEqual(['funnels.anfrage.renamedFrom']);
	});

	it('der statische Leser liefert die früheren Namen als Liste', () => {
		const result = readSiteConfig(`import { defineSite } from '@dealsystem/site/config';
export default defineSite({
	siteId: '11111111-1111-4111-8111-111111111111',
	funnels: {
		anfrage: {
			label: 'Anfrage',
			renamedFrom: 'kontakt',
			fields: [{ name: 'email', type: 'email', standardField: 'email', required: true, renamedFrom: ['mail'] }],
		},
	},
	collections: { objekte: { label: 'O', route: '/o/:slug', renamedFrom: 'angebote', fields: [{ name: 't', type: 'text' }] } },
	booking: { beratung: { renamedFrom: 'erstgespraech' } },
});
`);
		expect(result.problems).toEqual([]);
		expect(result.data!.funnels[0]).toMatchObject({
			key: 'anfrage',
			renamedFrom: ['kontakt'],
			fields: [{ name: 'email', renamedFrom: ['mail'] }],
		});
		expect(result.data!.collections[0]).toMatchObject({
			renamedFrom: ['angebote'],
			fields: [{ renamedFrom: [] }],
		});
		expect(result.data!.bookings[0]).toMatchObject({ key: 'beratung', renamedFrom: ['erstgespraech'] });
	});
});

describe('Manifest: renamedFrom immer als Liste, ohne frühere Namen gar nicht', () => {
	const config: SiteConfig = {
		siteId: 's1',
		funnels: {
			anfrage: { label: 'Anfrage', renamedFrom: 'kontakt', fields: [{ ...email, renamedFrom: 'mail' }] },
			neu: funnel(),
		},
		collections: {
			objekte: {
				label: 'Objekte',
				route: '/objekte/:slug',
				renamedFrom: ['angebote'],
				fields: [{ name: 'titel', type: 'text' }],
			},
		},
		booking: { beratung: { renamedFrom: 'erstgespraech' }, rueckruf: {} },
	};

	it('Fassung 2 mit reads und Listen', () => {
		const manifest = buildManifest(config, [], ['/']);
		expect(manifest.manifestVersion).toBe(2);
		expect(manifest.reads).toEqual({ snapshot: [1] });
		expect(manifest.funnels[0]).toMatchObject({ key: 'anfrage', renamedFrom: ['kontakt'] });
		expect(manifest.funnels[0]!.fields[0]!.renamedFrom).toEqual(['mail']);
		expect(manifest.funnels[1]).not.toHaveProperty('renamedFrom');
		expect(manifest.funnels[1]!.fields[0]).not.toHaveProperty('renamedFrom');
		expect(manifest.collections[0]).toMatchObject({ key: 'objekte', renamedFrom: ['angebote'] });
		expect(manifest.collections[0]!.fields[0]).not.toHaveProperty('renamedFrom');
		expect(manifest.bookings).toEqual([
			{ key: 'beratung', renamedFrom: ['erstgespraech'] },
			{ key: 'rueckruf' },
		]);
	});

	it('übernimmt beim Formular den Stand des früheren Schlüssels, bis der Core umgezogen ist', () => {
		const snapshot = normalizeSnapshot({ funnels: [{ key: 'kontakt', active: false }] });
		const data = buildSiteData(config, snapshot, [], {});
		expect(data.funnels.anfrage!.active).toBe(false);
		// Unbekannt: aktiv. Der neue Schlüssel schlägt den alten.
		expect(data.funnels.neu!.active).toBe(true);
		expect(
			funnelActive(
				[
					{ key: 'kontakt', active: false },
					{ key: 'anfrage', active: true },
				],
				'anfrage',
				'kontakt',
			),
		).toBe(true);
		expect(data.collections.objekte!.renamedFrom).toEqual(['angebote']);
	});
});

describe('Slots: renamedFrom wie aliases', () => {
	const page = (markup: string) =>
		`<script lang="ts">\n\timport { Text, RichText } from '@dealsystem/site';\n</script>\n\n${markup}\n`;

	it('liest einen Namen oder eine Liste und meldet beides zusammen unter aliases', () => {
		const slots = scanSlots(
			page(`<Text key="start.titel" default="T" renamedFrom="start.ueberschrift" aliases={['start.alt']} />
<RichText key="start.text" default="R" renamedFrom={['start.a', 'start.b']} />`),
			'src/routes/+page.svelte',
		);
		expect(slots.map((s) => [s.key, s.aliases])).toEqual([
			['start.titel', ['start.ueberschrift', 'start.alt']],
			['start.text', ['start.a', 'start.b']],
		]);
	});

	it('bricht bei ungültigem oder eigenem Schlüssel und bei Variablen ab', () => {
		const scan = (attr: string) => () =>
			scanSlots(page(`<Text key="start.titel" default="T" ${attr} />`), 'src/routes/+page.svelte');
		expect(scan('renamedFrom="Start Titel"')).toThrow(SlotScanError);
		expect(scan('renamedFrom="start.titel"')).toThrow(/eigenen Schlüssel/);
		expect(scan('renamedFrom={alt}')).toThrow(/feste/);
	});
});

describe('Lesen des Schnappschusses: Sammlungen und Felder unter altem Namen', () => {
	const entry = (slug: string, data: Record<string, unknown>, media: Record<string, unknown[]> = {}) => ({
		slug,
		publishedAt: `2026-0${slug.length}-01T00:00:00.000Z`,
		data,
		media,
	});
	const image = { id: 'm1', kind: 'image', alt: 'Haus', width: 1, height: 1, variants: [] };
	const snapshot = {
		snapshotVersion: 1,
		collections: {
			angebote: {
				source: 'cms',
				schemaHash: 'h',
				entries: [
					entry('altbau', { name: 'Altbau', preis: 1 }, { fotos: [image] }),
					entry('neu', { titel: 'Schon neu', name: 'x' }),
				],
			},
		},
	};
	const objekte = {
		route: '/objekte/:slug',
		renamedFrom: 'angebote',
		fields: [
			{ name: 'titel', type: 'text', renamedFrom: ['ueberschrift', 'name'] },
			{ name: 'preis', type: 'number' },
			{ name: 'bilder', type: 'gallery', renamedFrom: 'fotos' },
		],
	} as const;

	let dir: string;
	beforeAll(async () => {
		dir = await mkdtemp(join(tmpdir(), 'ds-rename-'));
		await writeFile(join(dir, 'content.json'), JSON.stringify(snapshot));
	});
	afterAll(() => rm(dir, { recursive: true, force: true }));
	beforeEach(() => {
		process.env[CONTENT_FILE_ENV] = join(dir, 'content.json');
		setSiteDataForTests(testSiteData({ collections: { objekte } }));
	});
	afterEach(() => {
		delete process.env[CONTENT_FILE_ENV];
		setSiteDataForTests(null);
	});

	it('getCollection, getEntry und collectionEntries finden die Einträge unter dem früheren Schlüssel', async () => {
		const entries = await getCollection('objekte', { sort: 'oldest' });
		expect(entries.map((e) => e.slug)).toEqual(['neu', 'altbau']);
		expect((await getEntry('objekte', 'altbau'))?.slug).toBe('altbau');
		expect(await collectionEntries('objekte')()).toEqual([{ slug: 'altbau' }, { slug: 'neu' }]);
	});

	it('Felder unter altem Namen erscheinen unter dem neuen, solange der neue leer ist', async () => {
		const altbau = await getEntry('objekte', 'altbau');
		expect(altbau!.data).toEqual({ titel: 'Altbau', preis: 1 });
		expect(altbau!.media).toEqual({ bilder: [image] });
		// Der neue Name hat schon einen Wert: er gilt, der alte bleibt liegen.
		expect((await getEntry('objekte', 'neu'))!.data).toEqual({ titel: 'Schon neu', name: 'x' });
	});

	it('Einträge unter dem neuen Schlüssel schlagen die unter dem alten', () => {
		const collections = normalizeSnapshot({
			collections: {
				angebote: { entries: [entry('alt', { titel: 'A' })] },
				objekte: { entries: [entry('neu', { titel: 'N' })] },
			},
		}).collections;
		expect(collectionEntriesOf(collections, 'objekte', objekte).map((e) => e.slug)).toEqual(['neu']);
		expect(collectionEntriesOf(collections, 'leer', undefined)).toEqual([]);
	});

	it('renamedFromList: Name, Liste, nichts', () => {
		expect(renamedFromList('a')).toEqual(['a']);
		expect(renamedFromList(['a', 'b'])).toEqual(['a', 'b']);
		expect(renamedFromList(undefined)).toEqual([]);
	});
});
