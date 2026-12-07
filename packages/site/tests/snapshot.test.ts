import { resolveImageSlot, resolveLinkSlot, resolveTextSlot } from '../src/lib/slots.js';
import { normalizeSnapshot } from '../src/lib/snapshot.js';

describe('normalizeSnapshot', () => {
	it('liefert für Unsinn einen leeren, vollständigen Schnappschuss', () => {
		for (const raw of [null, undefined, 'x', 5, [], {}]) {
			const snapshot = normalizeSnapshot(raw);
			expect(snapshot.site.locale).toBe('de');
			expect(snapshot.legal.company).toBe('');
			expect(snapshot.tracking).toEqual({ metaPixelId: null, googleTagId: null });
			expect(snapshot.funnels).toEqual([]);
			expect(snapshot.slots).toEqual({});
			expect(snapshot.collections).toEqual({});
		}
	});

	it('übernimmt nur bekannte Felder', () => {
		const snapshot = normalizeSnapshot({
			snapshotVersion: 1,
			site: { id: 's1', slug: 'kunde', name: 'Kunde', primaryHost: 'kunde.de', locale: 'de', geheim: 'x' },
			captcha: { provider: 'altcha' },
			legal: {
				company: 'Kunde GmbH',
				email: 'a@b.de',
				imprintHtml: '<p>Impressum</p>',
				vatId: 'DE1',
				kontakte: ['privat'],
			},
			tracking: { metaPixelId: '123456', googleTagId: '' },
			funnels: [{ key: 'kontakt', active: false, fields: [] }, { active: true }, 'x'],
			slots: {
				'start.hero.titel': { type: 'text', value: 'Hallo' },
				'start.leer': { type: 'text', value: null },
				'start.falsch': { type: 'video', value: 'x' },
				'start.kaputt': 'x',
			},
			collections: {
				angebote: { source: 'cms', schemaHash: 'h', entries: [{ slug: 'a', data: { t: 1 } }, { data: {} }] },
			},
		});
		expect(snapshot.site).toEqual({
			id: 's1',
			slug: 'kunde',
			name: 'Kunde',
			primaryHost: 'kunde.de',
			locale: 'de',
			salutation: 'sie',
		});
		// Angaben zum Captcha im Schnappschuss werden nicht gelesen.
		expect(snapshot).not.toHaveProperty('captcha');
		expect(snapshot.legal).toEqual({
			company: 'Kunde GmbH',
			address: '',
			email: 'a@b.de',
			phone: '',
			imprintHtml: '<p>Impressum</p>',
			privacyHtml: '',
		});
		expect(snapshot.tracking).toEqual({ metaPixelId: '123456', googleTagId: null });
		expect(snapshot.funnels).toEqual([{ key: 'kontakt', active: false }]);
		expect(Object.keys(snapshot.slots)).toEqual(['start.hero.titel']);
		expect(snapshot.collections.angebote!.entries).toEqual([
			{ slug: 'a', publishedAt: '', data: { t: 1 }, media: {} },
		]);
	});

	it('zählt nur source "override" mit Wert als Überschreibung', () => {
		const snapshot = normalizeSnapshot({
			slots: {
				'start.titel': { type: 'text', source: 'override', value: 'Aus dem CRM' },
				'start.standard': { type: 'text', source: 'default', value: null },
				// Widerspruch im Schnappschuss: im Zweifel gilt der Standard aus dem Code.
				'start.widerspruch': { type: 'text', source: 'default', value: 'darf nicht gelten' },
				'start.ohne-wert': { type: 'richtext', source: 'override', value: null },
				'start.alt-format': { type: 'text', value: 'ohne source' },
			},
		});
		expect(Object.keys(snapshot.slots).sort()).toEqual(['start.alt-format', 'start.titel']);
		expect(resolveTextSlot(snapshot.slots, 'start.titel')).toBe('Aus dem CRM');
		expect(resolveTextSlot(snapshot.slots, 'start.standard')).toBeNull();
		expect(resolveTextSlot(snapshot.slots, 'start.widerspruch')).toBeNull();
		expect(resolveTextSlot(snapshot.slots, 'start.ohne-wert')).toBeNull();
	});

	it('Anrede aus dem CRM: nur „du“ weicht ab, alles andere ist „sie“', () => {
		const salutation = (value: unknown) => normalizeSnapshot({ site: { salutation: value } }).site.salutation;
		expect(salutation('du')).toBe('du');
		expect(salutation('sie')).toBe('sie');
		for (const value of [undefined, null, 'Du', 'ihr', 1])
			expect(salutation(value), String(value)).toBe('sie');
	});

	it('verträgt null, wo der Core nichts eingetragen hat', () => {
		const snapshot = normalizeSnapshot({
			site: { id: 's1', slug: 'kunde', name: 'Kunde', primaryHost: null, locale: 'de' },
			legal: { company: null, address: null, email: null, phone: null, imprintHtml: null, privacyHtml: null },
			collections: {
				angebote: {
					source: 'cms',
					schemaHash: null,
					entries: [{ slug: 'a', publishedAt: null, data: {}, media: {} }],
				},
			},
		});
		expect(snapshot.site.primaryHost).toBe('');
		expect(snapshot.legal.company).toBe('');
		expect(snapshot.collections.angebote).toEqual({
			source: 'cms',
			schemaHash: '',
			entries: [{ slug: 'a', publishedAt: '', data: {}, media: {} }],
		});
	});
});

describe('Slots auflösen', () => {
	const overrides = {
		'start.titel': { type: 'text' as const, value: 'Aus dem CRM' },
		'start.alt': { type: 'text' as const, value: 'Alter Schlüssel' },
		'start.zahl': { type: 'text' as const, value: 5 },
		'start.link': { type: 'link' as const, value: { href: '/kontakt', label: 'Kontakt' } },
		'start.boese': { type: 'link' as const, value: { href: 'javascript:alert(1)', label: 'x' } },
		'start.bild': {
			type: 'image' as const,
			value: {
				id: 'm',
				kind: 'image',
				alt: 'Haus',
				width: 10,
				height: 10,
				variants: [{ url: '/a.jpg', width: 10, format: 'jpeg' }],
			},
		},
	};

	it('nimmt die Überschreibung, sonst null', () => {
		expect(resolveTextSlot(overrides, 'start.titel')).toBe('Aus dem CRM');
		expect(resolveTextSlot(overrides, 'start.fehlt')).toBeNull();
	});

	it('findet den Text unter einem früheren Schlüssel', () => {
		expect(resolveTextSlot(overrides, 'start.neu', ['start.nix', 'start.alt'])).toBe('Alter Schlüssel');
		expect(resolveTextSlot(overrides, 'start.titel', ['start.alt'])).toBe('Aus dem CRM');
	});

	it('fällt bei falschem Typ auf den Standard zurück statt zu werfen', () => {
		expect(resolveTextSlot(overrides, 'start.zahl')).toBeNull();
		expect(resolveTextSlot(overrides, 'start.link')).toBeNull();
		expect(resolveLinkSlot(overrides, 'start.titel')).toBeNull();
		expect(resolveImageSlot(overrides, 'start.titel')).toBeNull();
	});

	it('löst Link und Bild auf und verwirft gefährliche Ziele', () => {
		expect(resolveLinkSlot(overrides, 'start.link')).toEqual({
			href: '/kontakt',
			label: 'Kontakt',
			newTab: false,
		});
		expect(resolveLinkSlot(overrides, 'start.boese')).toBeNull();
		expect(resolveImageSlot(overrides, 'start.bild')).toMatchObject({ id: 'm', alt: 'Haus' });
	});

	it('lässt sich von Schlüsseln wie __proto__ nicht täuschen', () => {
		expect(resolveTextSlot({}, '__proto__')).toBeNull();
		expect(resolveTextSlot({}, 'constructor')).toBeNull();
	});
});

describe('snapshotVersion', () => {
	it('liest Fassung 1 und alte Kopien ohne Angabe', () => {
		expect(normalizeSnapshot({ snapshotVersion: 1 }).snapshotVersion).toBe(1);
		expect(normalizeSnapshot({ site: { name: 'Alt' } }).site.name).toBe('Alt');
		expect(normalizeSnapshot({ snapshotVersion: null }).snapshotVersion).toBe(1);
	});

	it('bricht bei einer unbekannten Fassung laut ab, mit Hinweis zum Aktualisieren', () => {
		for (const version of [2, 0, '1', 'zwei']) {
			expect(() => normalizeSnapshot({ snapshotVersion: version }), String(version)).toThrow(
				`Dieser Stand des SDK kennt den Inhalts-Schnappschuss nicht (Fassung ${version}). Aktualisiere: npx dealsystem@latest upgrade`,
			);
		}
	});
});
