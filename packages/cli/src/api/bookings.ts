// Stand der Terminbuchungen, wie ihn der Server jetzt meldet (`GET /websites/{id}/bookings`). `status` gibt ihn aus,
// damit der Agent nicht aus der Vorschau oder `dev` auf den Stand im CRM schließt.

import { oneLine } from '../cli/untrusted.js';
import type { WebsiteBooking } from './types.js';

/** Ort im CRM, an dem der Inhaber einer Terminbuchung die Buchungsseite zuordnet oder sie einschaltet. */
const ASSIGN_PLACE = 'Eigene Website → Formulare, Abschnitt Terminbuchungen';

/** Grund in Menschensprache, warum die Seite unter diesem Schlüssel keine Buchung annimmt. */
function reasonText(booking: WebsiteBooking): string {
	switch (booking.unavailableReason) {
		case 'inactive':
			return `im CRM ausgeschaltet (${ASSIGN_PLACE})`;
		case 'no_event_type':
			return `im CRM ist keine Buchungsseite zugeordnet (${ASSIGN_PLACE})`;
		case 'event_type_inactive':
			return 'die zugeordnete Buchungsseite ist im CRM unter Kalender → Buchungsseiten ausgeschaltet';
		case 'termine_app_disabled':
			return 'die App „Termine“ ist in diesem Workspace nicht aktiv';
		default:
			return `Grund laut DealSystem: ${oneLine(booking.unavailableReason ?? 'unbekannt', 60)}`;
	}
}

/**
 * Textzeilen für `status`. `null` = Stand unbekannt (älterer Core, Fehler beim Abruf): eine Zeile, kein Abbruch.
 * Ohne Buchungen „keine“; DealSystem kennt sie erst aus einer hochgeladenen Version.
 */
export function bookingStatusLines(bookings: WebsiteBooking[] | null): string[] {
	if (bookings === null) return ['Terminbuchungen: unbekannt (DealSystem hat den Stand nicht geliefert).'];
	if (bookings.length === 0)
		return ['Terminbuchungen: keine (DealSystem kennt sie erst aus einer hochgeladenen Version).'];
	return [
		'Terminbuchungen (Stand im CRM jetzt):',
		...bookings.map((b) => {
			const name = b.eventType ? `Buchungsseite „${oneLine(b.eventType.name, 80)}“, ` : '';
			const state = b.accepting ? 'buchbar' : `nicht buchbar, ${reasonText(b)}`;
			return `  ${oneLine(b.key, 60)}: ${name}${state}`;
		}),
	];
}
