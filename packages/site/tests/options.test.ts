import { validateSiteConfig } from '../src/lib/config/index.js';
import { readSiteConfig } from '../src/lib/config/static/index.js';
import { validateField } from '../src/lib/client/validation.js';
import { normalizeOptions, optionLabel } from '../src/lib/options.js';
import { buildManifest } from '../src/lib/vite/index.js';
import type { SiteConfig } from '../src/lib/types.js';

const email = { name: 'email', type: 'email', standardField: 'email', required: true } as const;

function withOptions(options: unknown, type = 'select'): SiteConfig {
	return {
		siteId: 's1',
		funnels: { kontakt: { label: 'Kontakt', fields: [email, { name: 'art', type, options }] } },
	} as unknown as SiteConfig;
}

describe('Auswahlwerte: Kurzform und { value, label }', () => {
	it('nimmt beide Formen gemischt an', () => {
		expect(validateSiteConfig(withOptions(['Wohnung', { value: 'haus', label: 'Haus mit Garten' }]))).toEqual(
			[],
		);
		expect(validateSiteConfig(withOptions([{ value: 'a_b-1', label: 'A' }], 'multiselect'))).toEqual([]);
	});

	it('meldet ungültige value, leere oder zu lange label, unbekannte Angaben und Unsinn', () => {
		const problems = validateSiteConfig(
			withOptions([
				{ value: 'Haus', label: 'Haus' },
				{ value: 'x'.repeat(65), label: 'Lang' },
				{ value: 'leer', label: ' ' },
				{ value: 'lang', label: 'x'.repeat(201) },
				{ value: 'extra', label: 'Extra', farbe: 'rot' },
				42,
				'',
			]),
		);
		expect(problems.map((p) => p.path)).toEqual([
			'funnels.kontakt.fields[1].options[0].value',
			'funnels.kontakt.fields[1].options[1].value',
			'funnels.kontakt.fields[1].options[2].label',
			'funnels.kontakt.fields[1].options[3].label',
			'funnels.kontakt.fields[1].options[4].farbe',
			'funnels.kontakt.fields[1].options[5]',
			'funnels.kontakt.fields[1].options[6]',
		]);
		expect(problems[0]!.message).toMatch(/Kleinbuchstaben, Ziffern, _ und -/);
	});

	// Der Core kürzt Leerraum am Rand und Steuerzeichen weg. 'Wohnung ' wäre dort ein anderer Wert als im Formular,
	// und ein Pflicht-Select ließe jede Anfrage mit 422 scheitern.
	it('meldet Leerraum am Rand und Steuerzeichen in Kurzform und label', () => {
		const problems = validateSiteConfig(
			withOptions([
				'Wohnung ',
				' Haus',
				'Zeile\u0007',
				{ value: 'efh', label: 'Einfamilienhaus ' },
				'Mehr Familien',
				{ value: 'gut', label: 'Gut' },
			]),
		);
		expect(problems.map((p) => p.path)).toEqual([
			'funnels.kontakt.fields[1].options[0]',
			'funnels.kontakt.fields[1].options[1]',
			'funnels.kontakt.fields[1].options[2]',
			'funnels.kontakt.fields[1].options[3].label',
		]);
		expect(problems[0]!.message).toBe(
			'Der Auswahlwert "Wohnung " hat Leerzeichen am Rand oder Steuerzeichen. Schreib ihn ohne: "Wohnung".',
		);
		expect(problems[3]!.message).toMatch(/label "Einfamilienhaus " hat Leerzeichen am Rand/);
	});

	it('Werte sind je Feld eindeutig, auch zwischen Kurzform und Objekt', () => {
		const problems = validateSiteConfig(
			withOptions(['wohnung', { value: 'wohnung', label: 'Wohnung' }, 'Haus', 'Haus']),
		);
		expect(problems).toEqual([
			{ path: 'funnels.kontakt.fields[1].options[1]', message: expect.stringMatching(/"wohnung" .*doppelt/) },
			{ path: 'funnels.kontakt.fields[1].options[3]', message: expect.stringMatching(/"Haus" .*doppelt/) },
		]);
	});

	it('gilt auch für Sammlungsfelder und höchstens 100 Werte', () => {
		const problems = validateSiteConfig({
			siteId: 's1',
			collections: {
				objekte: {
					label: 'Objekte',
					route: '/objekte/:slug',
					fields: [
						{ name: 'status', type: 'select', options: [{ value: 'Frei', label: 'Frei' }] },
						{ name: 'viele', type: 'multiselect', options: Array.from({ length: 101 }, (_, i) => `W${i}`) },
					],
				},
			},
		});
		expect(problems.map((p) => p.path)).toEqual([
			'collections.objekte.fields[0].options[0].value',
			'collections.objekte.fields[1].options',
		]);
	});

	it('meldet über den statischen Leser als STR-005 (structure), nicht als Schlüssel-Fehler', () => {
		const result = readSiteConfig(`import { defineSite } from '@dealsystem/site/config';
export default defineSite({
	siteId: '11111111-1111-4111-8111-111111111111',
	funnels: {
		kontakt: {
			label: 'Kontakt',
			fields: [
				{ name: 'email', type: 'email', standardField: 'email', required: true },
				{ name: 'art', type: 'select', options: ['a', { value: 'a', label: 'A' }] },
			],
		},
	},
});
`);
		expect(result.problems).toEqual([
			expect.objectContaining({ kind: 'structure', path: 'funnels.kontakt.fields[1].options[1]', line: 9 }),
		]);
	});
});

describe('normalizeOptions und optionLabel', () => {
	const field = { options: ['Wohnung', { value: 'haus', label: 'Haus mit Garten' }] } as const;

	it('macht aus der Kurzform value = label', () => {
		expect(normalizeOptions(field.options)).toEqual([
			{ value: 'Wohnung', label: 'Wohnung' },
			{ value: 'haus', label: 'Haus mit Garten' },
		]);
		expect(normalizeOptions(undefined)).toEqual([]);
	});

	it('findet die Beschriftung zum Wert; Unbekanntes kommt unverändert zurück', () => {
		expect(optionLabel(field, 'haus')).toBe('Haus mit Garten');
		expect(optionLabel(field, 'Wohnung')).toBe('Wohnung');
		expect(optionLabel(field, 'alt')).toBe('alt');
		expect(optionLabel(undefined, 'x')).toBe('x');
	});

	it('Prüfung im Browser vergleicht mit value, nicht mit der Beschriftung', () => {
		const select = { name: 'art', type: 'select', options: field.options } as const;
		expect(validateField(select, 'haus')).toBeNull();
		expect(validateField(select, 'Haus mit Garten')).toMatch(/wählen Sie bei/);
	});
});

describe('Manifest: Optionen immer als Objekte', () => {
	it('meldet Kurzform und Objektform als { value, label }, an Formularen und Sammlungen', () => {
		const manifest = buildManifest(
			{
				siteId: 's1',
				funnels: {
					kontakt: {
						label: 'Kontakt',
						fields: [
							email,
							{ name: 'art', type: 'select', options: ['Wohnung', { value: 'haus', label: 'Haus' }] },
						],
					},
				},
				collections: {
					objekte: {
						label: 'Objekte',
						route: '/objekte/:slug',
						fields: [{ name: 'status', type: 'select', options: [{ value: 'frei', label: 'Frei' }] }],
					},
				},
			},
			[],
			[],
		);
		expect(manifest.funnels[0]!.fields[1]).toEqual({
			name: 'art',
			type: 'select',
			options: [
				{ value: 'Wohnung', label: 'Wohnung' },
				{ value: 'haus', label: 'Haus' },
			],
		});
		// Felder ohne Auswahl bekommen keine leere Liste.
		expect(manifest.funnels[0]!.fields[0]).toEqual(email);
		expect(manifest.collections[0]!.fields[0]!.options).toEqual([{ value: 'frei', label: 'Frei' }]);
	});
});
