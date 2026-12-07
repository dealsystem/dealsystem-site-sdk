// `<PrivacyNote>`: derselbe feste Datenschutz-Hinweis wie in `<LeadForm>` und `<Booker>`, für eigene Oberflächen
// (`createLeadClient`, `createBookingClient`). Eine Quelle für Text, Ziel und Marker.
import { render } from '@testing-library/svelte';
import PrivacyNote from '../src/lib/components/PrivacyNote.svelte';
import { setSiteDataForTests } from '../src/lib/internal/siteData.js';
import { testSiteData } from './helpers.js';

afterEach(() => setSiteDataForTests(null));

const note = (container: HTMLElement) => container.querySelector('[data-ds-privacy-note]')!;

describe('PrivacyNote', () => {
	it('Anfrage in Sie-Form mit Link auf /datenschutz und Marker', () => {
		setSiteDataForTests(testSiteData());
		const { container } = render(PrivacyNote);
		expect(note(container)).toHaveTextContent(
			'Ihre Angaben verwenden wir, um Ihre Anfrage zu bearbeiten. Mehr dazu in unserer Datenschutzerklärung.',
		);
		expect(note(container).querySelector('a')).toHaveAttribute('href', '/datenschutz');
	});

	it('Termin in Du-Form, eigene Klasse zusätzlich', () => {
		const data = testSiteData();
		setSiteDataForTests({ ...data, site: { ...data.site, salutation: 'du' } });
		const { container } = render(PrivacyNote, { kind: 'booking', class: 'mein-hinweis' });
		expect(note(container)).toHaveTextContent(
			'Deine Angaben verwenden wir, um deinen Termin zu vereinbaren. Mehr dazu in unserer Datenschutzerklärung.',
		);
		expect(note(container)).toHaveClass('ds-privacy-note', 'mein-hinweis');
	});

	it('ohne Seitendaten: Sie-Form', () => {
		const { container } = render(PrivacyNote, { kind: 'lead' });
		expect(note(container)).toHaveTextContent(/^Ihre Angaben/);
	});
});
