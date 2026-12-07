// Preise stehen im CRM als Zahl (Feldtyp `number`), damit sich danach sortieren und filtern lässt.
// Einheit und Tausenderpunkte setzt erst die Ausgabe: 320000 → „320.000 €“.

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/** Preis zum Anzeigen; leer, wenn keiner eingetragen ist. */
export function preisText(preis: number | null | undefined): string {
	return typeof preis === 'number' && Number.isFinite(preis) ? euro.format(preis) : '';
}
