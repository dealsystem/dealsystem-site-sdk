import { defineSite } from '../../src/lib/config/index.js';

export default defineSite({
	siteId: 's1',
	external: { video: { preset: 'youtube' } },
	collections: {
		angebote: {
			source: 'cms',
			label: 'Angebote',
			route: '/angebote/:slug',
			fields: [
				{ name: 'titel', type: 'text', required: true },
				{ name: 'preis', type: 'number' },
				{ name: 'beschreibung', type: 'richtext' },
				{ name: 'bilder', type: 'gallery' },
				{
					name: 'status',
					type: 'select',
					required: true,
					options: [{ value: 'frei', label: 'Frei' }, 'reserviert'],
					renamedFrom: 'zustand',
				},
				{ name: 'merkmale', type: 'multiselect', options: ['Balkon', { value: 'garten', label: 'Garten' }] },
			],
		},
	},
	funnels: {
		kontakt: {
			label: 'Kontakt',
			fields: [
				{ name: 'email', type: 'email', standardField: 'email', required: true },
				{ name: 'nachricht', type: 'textarea' },
				{ name: 'art', type: 'select', options: [{ value: 'kauf', label: 'Kauf' }, 'Miete'] },
				{ name: 'themen', type: 'multiselect', options: ['Haus', 'Wohnung'] },
			],
		},
	},
});
