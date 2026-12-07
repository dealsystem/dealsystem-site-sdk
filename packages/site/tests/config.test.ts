import {
	buildCspDirectives,
	defineSite,
	handleHttpError,
	parseApiBase,
	siteApiOrigin,
	validateSiteConfig,
} from '../src/lib/config/index.js';

const valid = {
	siteId: 's1',
	collections: {
		angebote: {
			source: 'cms',
			label: 'Angebote',
			route: '/angebote/:slug',
			indexRoute: '/angebote',
			fields: [
				{ name: 'titel', type: 'text', required: true },
				{ name: 'bilder', type: 'gallery' },
			],
		},
	},
	funnels: {
		kontakt: {
			label: 'Kontakt',
			fields: [
				{ name: 'email', type: 'email', standardField: 'email', required: true },
				{ name: 'nachricht', type: 'textarea' },
			],
		},
	},
} as const;

describe('defineSite', () => {
	it('gibt eine gültige Konfiguration unverändert zurück', () => {
		expect(defineSite(valid)).toBe(valid);
		expect(validateSiteConfig(valid)).toEqual([]);
	});

	it('läuft ohne siteId, meldet sie aber in validateSiteConfig', () => {
		expect(() => defineSite({ siteId: '' })).not.toThrow();
		expect(validateSiteConfig({ siteId: '' })).toEqual([
			{ path: 'siteId', message: expect.stringContaining('npx dealsystem init') },
		]);
	});

	it('verlangt ein E-Mail- oder Telefonfeld je Formular', () => {
		const config = {
			siteId: 's',
			funnels: { kontakt: { label: 'K', fields: [{ name: 'nachricht', type: 'textarea' }] } },
		};
		expect(() => defineSite(config as never)).toThrow(/E-Mail- oder Telefonfeld/);
	});

	it('nennt alle Probleme auf einmal, mit Stelle und Korrektur', () => {
		const problems = validateSiteConfig({
			siteId: 's',
			funnels: {
				'Kontakt Formular': { label: '', fields: [{ name: 'e-mail', type: 'email' }] },
				anfrage: {
					label: 'Anfrage',
					fields: [
						{ name: 'email', type: 'mail', standardField: 'email' },
						{ name: 'art', type: 'select', standardField: 'phone' },
						{ name: 'art', type: 'text', standardField: 'name' },
					],
				},
			},
			collections: {
				angebote: { label: 'Angebote', route: '/angebote', source: 'object', slugFrom: 'fehlt', fields: [] },
			},
		});
		const paths = problems.map((p) => p.path);
		expect(paths).toEqual(
			expect.arrayContaining([
				'funnels.Kontakt Formular',
				'funnels.Kontakt Formular.label',
				'funnels.Kontakt Formular.fields[0].name',
				'funnels.anfrage.fields[0].type',
				'funnels.anfrage.fields[1].options',
				'funnels.anfrage.fields[2].name',
				'collections.angebote.source',
				'collections.angebote.route',
				'collections.angebote.fields',
				'collections.angebote.slugFrom',
			]),
		);
		expect(problems.find((p) => p.path === 'funnels.anfrage.fields[0].type')!.message).toContain('email');
		expect(problems.some((p) => p.message.includes('standardField "name"'))).toBe(true);
	});

	it('übersteht Unsinn als Eingabe', () => {
		expect(validateSiteConfig(null)).toHaveLength(1);
		expect(validateSiteConfig({ siteId: 's', funnels: [], collections: 'x' }).map((p) => p.path)).toEqual([
			'funnels',
			'collections',
		]);
	});
});

describe('handleHttpError', () => {
	const details = { status: 404, referrer: '/', message: '404 /x (linked from /)' };

	it('lässt Medien aus dem CRM durch, die es beim Build noch nicht gibt', () => {
		expect(() => handleHttpError({ ...details, path: '/_ds/media/s1/a1/480.jpg' })).not.toThrow();
	});

	it('bricht bei jedem anderen toten Link mit einer Anleitung ab', () => {
		expect(() => handleHttpError({ ...details, path: '/kontackt' })).toThrow(
			/Der Link \/kontackt auf der Seite \/ führt ins Leere/,
		);
		expect(() => handleHttpError({ ...details, path: '/_dsx/a.jpg', referrer: null })).toThrow(
			/führt ins Leere/,
		);
	});
});

describe('Grenzen der Site-API', () => {
	it('lehnt mehr als 60 Felder je Formular ab', () => {
		const fields = [
			{ name: 'email', type: 'email', standardField: 'email' },
			...Array.from({ length: 60 }, (_, i) => ({ name: `feld${i}`, type: 'text' })),
		];
		const problems = validateSiteConfig({ siteId: 's', funnels: { kontakt: { label: 'K', fields } } });
		expect(problems).toEqual([
			{ path: 'funnels.kontakt.fields', message: expect.stringContaining('höchstens 60') },
		]);
	});

	it('lehnt Feldnamen über 64 Zeichen ab', () => {
		const problems = validateSiteConfig({
			siteId: 's',
			funnels: {
				kontakt: { label: 'K', fields: [{ name: 'a'.repeat(65), type: 'email', standardField: 'email' }] },
			},
		});
		expect(problems[0]!.path).toBe('funnels.kontakt.fields[0].name');
	});
});

describe('siteApiOrigin', () => {
	afterEach(() => {
		delete process.env.PUBLIC_DEALSYSTEM_API;
	});

	it('nimmt die Adresse der Site-API aus PUBLIC_DEALSYSTEM_API, nur Schema und Host', () => {
		process.env.PUBLIC_DEALSYSTEM_API = 'https://staging.dealsystem.io/irgendwas';
		expect(siteApiOrigin()).toBe('https://staging.dealsystem.io');
		process.env.PUBLIC_DEALSYSTEM_API = 'http://localhost:5173';
		expect(siteApiOrigin()).toBe('http://localhost:5173');
	});

	it('fällt ohne Angabe oder bei Unsinn auf die Adresse von DealSystem zurück', () => {
		expect(siteApiOrigin()).toBe('https://app.dealsystem.io');
		for (const value of [
			'',
			'  ',
			'kein-url',
			'javascript:alert(1)',
			"'unsafe-inline'",
			'//fremd.de',
			'/../x',
		]) {
			process.env.PUBLIC_DEALSYSTEM_API = value;
			expect(siteApiOrigin(), value).toBe('https://app.dealsystem.io');
		}
	});

	it('ein Pfad derselben Seite (/_ds/api) ergibt self, die CSP nennt self nur einmal', () => {
		process.env.PUBLIC_DEALSYSTEM_API = '/_ds/api';
		expect(siteApiOrigin()).toBe('self');
		expect(buildCspDirectives([], siteApiOrigin())['connect-src']!.filter((s) => s === 'self')).toEqual([
			'self',
		]);
		expect(buildCspDirectives([], 'https://app.dealsystem.io')['connect-src']).toContain(
			'https://app.dealsystem.io',
		);
	});
});

describe('parseApiBase', () => {
	it('Adresse oder Pfad derselben Seite, ohne / am Ende; leer bleibt leer', () => {
		expect(parseApiBase('https://app.dealsystem.io/')).toBe('https://app.dealsystem.io');
		expect(parseApiBase(' http://localhost:5173 ')).toBe('http://localhost:5173');
		expect(parseApiBase('https://staging.dealsystem.io/core/')).toBe('https://staging.dealsystem.io/core');
		expect(parseApiBase('/_ds/api/')).toBe('/_ds/api');
		expect(parseApiBase(undefined)).toBe('');
		expect(parseApiBase('  ')).toBe('');
	});

	it('alles andere ist ungültig', () => {
		for (const value of [
			'//fremd.de/api',
			'/a/../b',
			'/_ds/api?x=1',
			'/_ds/api#a',
			'javascript:alert(1)',
			'ftp://x.de',
			'https://a.de/?x=1',
			'https://nutzer:pw@a.de',
			'kein-url',
		]) {
			expect(parseApiBase(value), value).toBeNull();
		}
	});
});

describe('booking', () => {
	const base = { siteId: 's1' };
	it('gültige Buchungen ohne Meldung; label und eventType sind optional', () => {
		expect(
			validateSiteConfig({
				...base,
				booking: { erstgespraech: { label: 'Erstgespräch', eventType: 'erstgespraech' }, rueckruf: {} },
			}),
		).toEqual([]);
	});

	it('Schlüssel wie beim Core (kebab, höchstens 50), unbekannte Angaben, leeres label, falscher Slug', () => {
		const problems = validateSiteConfig({
			...base,
			booking: {
				Erstgespraech: {},
				['a'.repeat(51)]: {},
				termin: { label: '', eventType: 'Erst Gespräch', dauer: 30 },
			},
		});
		expect(problems.map((p) => p.path)).toEqual([
			'booking.Erstgespraech',
			`booking.${'a'.repeat(51)}`,
			'booking.termin.dauer',
			'booking.termin.label',
			'booking.termin.eventType',
		]);
		expect(problems.find((p) => p.path === 'booking.termin.dauer')!.message).toContain(
			'Erlaubt: label, eventType',
		);
	});

	it('höchstens 20 Buchungen je Seite (mehr übernimmt der Core nicht)', () => {
		const booking = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`termin-${i}`, {}]));
		expect(validateSiteConfig({ ...base, booking }).map((p) => p.path)).toEqual(['booking']);
		expect(() => defineSite({ ...base, booking })).toThrow(/Höchstens 20 Terminbuchungen/);
	});
});

describe('consent', () => {
	const base = { siteId: 's1' };
	it('banner ist dealsystem oder own', () => {
		expect(validateSiteConfig({ ...base, consent: { banner: 'own' } })).toEqual([]);
		expect(validateSiteConfig({ ...base, consent: { banner: 'dealsystem' } })).toEqual([]);
		expect(validateSiteConfig({ ...base, consent: {} })).toEqual([]);
	});

	it('meldet falsche Werte, unbekannte Angaben und kein Objekt', () => {
		expect(validateSiteConfig({ ...base, consent: { banner: 'cookiebot' } }).map((p) => p.path)).toEqual([
			'consent.banner',
		]);
		expect(
			validateSiteConfig({ ...base, consent: { banner: 'own', anrede: 'du' } }).map((p) => p.path),
		).toEqual(['consent.anrede']);
		expect(validateSiteConfig({ ...base, consent: 'own' }).map((p) => p.path)).toEqual(['consent']);
		expect(() => defineSite({ ...base, consent: { banner: 'x' } } as never)).toThrow(/setConsent/);
	});
});

describe('versteckte Felder: from.query', () => {
	const withQuery = (query: string) =>
		validateSiteConfig({
			...valid,
			funnels: {
				kontakt: {
					label: 'Kontakt',
					fields: [
						{ name: 'email', type: 'email', standardField: 'email', required: true },
						{ name: 'quelle', type: 'hidden', from: { query } },
					],
				},
			},
		} as never).filter((p) => p.path.endsWith('.from.query'));

	it('Parameter, die die Seite weitergibt, ohne Meldung (auch mit Begriff als Teilwort)', () => {
		for (const query of ['partner', 'keyword', 'promocode', 'hotel', 'ref'])
			expect(withQuery(query), query).toEqual([]);
	});

	it('Klick-IDs und geschützte Wortteile: Meldung statt stillem leerem Feld', () => {
		for (const query of ['gclid', 'fbclid', '_fbp', 'email', 'api_key', 'firstName', 'code', 'promo_code']) {
			const [problem] = withQuery(query);
			expect(problem?.message, query).toContain(`Den Parameter "${query}" gibt die Seite nie weiter`);
		}
	});
});
