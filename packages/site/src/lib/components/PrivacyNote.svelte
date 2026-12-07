<!--
@component
Datenschutz-Hinweis über dem Absenden: ein Satz in der Anrede der Seite (Sie oder
Du) mit Link auf `/datenschutz`. Fest: Text und Ziel lassen sich nicht ändern.
`<LeadForm>` und `<Booker>` bringen ihn schon mit; in einer eigenen Oberfläche
mit `createLeadClient()` oder `createBookingClient()` setzt du ihn selbst, direkt
über den Knopf zum Absenden.

```svelte
<PrivacyNote kind="lead" />
```
-->
<script lang="ts" module>
	export interface PrivacyNoteProps {
		/** `lead` für eine Anfrage (Standard), `booking` für eine Terminbuchung. */
		kind?: 'lead' | 'booking';
		/** Eigene Klasse für die Gestaltung. */
		class?: string;
	}
</script>

<script lang="ts">
	import { PRIVACY_NOTE_HREF, PRIVACY_NOTE_TEXTS } from '../texts/form.js';
	import { siteSalutation } from '../texts/resolve.js';

	let { kind = 'lead', class: className }: PrivacyNoteProps = $props();

	// Anrede beim Anlegen lesen, wie `<LeadForm>` und `<Booker>` (die Seitendaten hängen am Komponentenbaum).
	const texts = PRIVACY_NOTE_TEXTS[siteSalutation()];
	const text = $derived(texts[kind === 'booking' ? 'booking' : 'lead']);
</script>

<p class={['ds-privacy-note', className]} data-ds-privacy-note>
	{text.before}
	<a href={PRIVACY_NOTE_HREF}>{text.link}</a>.
</p>
